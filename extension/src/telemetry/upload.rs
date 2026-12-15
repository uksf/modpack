use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use super::clock;
use super::delivery::SealId;
use super::uploader::{Tick, Uploader};

const CLOCK_SAMPLES: u32 = 3;
const CLOCK_EVERY: Duration = Duration::from_secs(600);

#[derive(Clone)]
pub struct Config {
    pub root: PathBuf,
    pub base_url: String,
    pub role: String,
    pub token: String,
    pub token_gen: u64,
    pub server: String,
    pub slot: String,
    pub launch: String,
}

impl Config {
    pub const fn new() -> Self {
        Self { root: PathBuf::new(), base_url: String::new(), role: String::new(), token: String::new(), token_gen: 0, server: String::new(), slot: String::new(), launch: String::new() }
    }
}

pub fn token_label(role: &str, token_present: bool, auth_failed: bool, missing: bool) -> &'static str {
    if role == "client" && missing {
        return "missing";
    }
    if auth_failed {
        return "tokenRejected";
    }
    if role != "client" {
        return "none";
    }
    if token_present { "ready" } else { "missing" }
}

pub struct Writer {
    pub state: String,
    pub segments: u64,
    pub bytes: u64,
    pub sha: String,
    pub rows: u64,
    pub dropped: u64,
    pub final_seal: Option<SealId>,
    pub token: &'static str,
}

impl Writer {
    pub fn idle() -> Self {
        Self { state: "idle".to_string(), segments: 0, bytes: 0, sha: String::new(), rows: 0, dropped: 0, final_seal: None, token: "none" }
    }
}

struct Published {
    pending: u64,
    error: String,
    auth_failed: bool,
    token_missing: bool,
    role: String,
    token_present: bool,
}

static CONFIG: Mutex<Config> = Mutex::new(Config::new());
static PUBLISHED: Mutex<Published> = Mutex::new(Published { pending: 0, error: String::new(), auth_failed: false, token_missing: false, role: String::new(), token_present: false });
static STARTED: AtomicBool = AtomicBool::new(false);

pub fn bind_owner(root: &std::path::Path, slot: &super::identity::Slot, role: &str) {
    {
        let mut config = lock(&CONFIG);
        config.root = root.to_path_buf();
        config.role = role.to_string();
        config.base_url = resolve_base(role);
        config.server = slot.server.clone();
        config.slot = slot.slot.clone();
        config.launch = slot.launch.clone();
    }
    lock(&PUBLISHED).role = role.to_string();
    super::owner::bind();
    start_thread();
    super::wake::signal();
}

fn start_thread() {
    if STARTED.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return;
    }
    if std::thread::Builder::new().name("uksf-telemetry-upload".to_string()).spawn(run).is_err() {
        STARTED.store(false, Ordering::Release);
        log::error!("telemetry upload thread failed to start");
    }
}

pub fn set_token(token: &str) {
    let mut config = lock(&CONFIG);
    config.token = token.to_string();
    config.token_gen = config.token_gen.saturating_add(1);
    let present = !config.token.is_empty();
    drop(config);
    let mut published = lock(&PUBLISHED);
    published.token_present = present;
    published.auth_failed = false;
    super::wake::signal();
}

pub fn format_status(writer: &Writer, warning: &str) -> String {
    let (offset, rtt) = clock::snapshot();
    let published = lock(&PUBLISHED);
    let token_state = token_label(&published.role, published.token_present, published.auth_failed, published.token_missing);
    let final_seal = match &writer.final_seal {
        Some(id) => format!("[{},{},{},{}]", sqf_string(&id.run), sqf_string(&id.producer), id.seg_no, sqf_string(&id.sha)),
        None => "[]".to_string(),
    };
    format!(
        "[{},{},{},{},{},{},{},{},{},{},{},{},{},{}]",
        sqf_string(&writer.state),
        writer.segments,
        writer.bytes,
        sqf_string(&writer.sha),
        writer.rows,
        writer.dropped,
        published.pending,
        sqf_string(&published.error),
        sqf_string(token_state),
        offset,
        rtt,
        sqf_string(warning),
        final_seal,
        sqf_string(writer.token)
    )
}

fn publish(uploader: &Uploader) {
    let mut published = lock(&PUBLISHED);
    published.pending = uploader.pending;
    published.error = uploader.last_error().to_string();
    published.auth_failed = uploader.auth_failed;
    published.token_missing = uploader.token_missing();
}

fn run() {
    let mut uploader = Uploader::new(PathBuf::new()).gated();
    let mut clock_not_before = Instant::now();
    let mut burst_left = CLOCK_SAMPLES;
    let mut burst_best: Option<(i64, u32)> = None;
    let mut pace = super::upload_pace::Pace::new(Instant::now());
    loop {
        let config = lock(&CONFIG).clone();
        if config.token_gen != uploader.config.token_gen {
            uploader.auth_failed = false;
        }
        uploader.config = config;
        let now = Instant::now();
        if burst_left > 0 && now >= clock_not_before && !uploader.config.base_url.is_empty() {
            match sample_clock(&uploader.config.base_url) {
                Ok(sample) => {
                    burst_best = Some(clock::prefer(burst_best, sample));
                    burst_left -= 1;
                    if burst_left == 0 {
                        if let Some((offset, rtt)) = burst_best {
                            clock::store(offset, rtt);
                        }
                        burst_best = None;
                        burst_left = CLOCK_SAMPLES;
                        clock_not_before = now + CLOCK_EVERY;
                    }
                }
                Err(error) => {
                    log::warn!("telemetry clock sample failed: {error}");
                    clock_not_before = now + Duration::from_secs(5);
                }
            }
            std::thread::sleep(Duration::from_millis(20));
            continue;
        }
        let generation = super::wake::generation();
        let clock_at = (burst_left > 0 && !uploader.config.base_url.is_empty()).then_some(clock_not_before);
        let Some(tick) = super::upload_pace::service(&mut uploader, &mut pace, now, generation) else {
            park(&pace, clock_at);
            continue;
        };
        if super::wake::generation() != generation {
            pace.missed(now);
        }
        publish(&uploader);
        if let Tick::Waiting(_) = tick {
            park(&pace, clock_at);
        }
    }
}

fn park(pace: &super::upload_pace::Pace, clock_at: Option<Instant>) {
    let now = Instant::now();
    let mut deadline = pace.deadline(now);
    if let Some(at) = clock_at {
        deadline = deadline.min(at);
    }
    let wait = deadline.saturating_duration_since(Instant::now());
    if !wait.is_zero() {
        let _ = super::wake::wait(pace.seen(), wait);
    }
}

pub fn sample_clock(base: &str) -> Result<(i64, u32), String> {
    let before = clock::utc_now_ms();
    let url = format!("{}/telemetry/time", base.trim_end_matches('/'));
    let response = ureq::get(&url).timeout(Duration::from_secs(5)).call().map_err(|error| error.to_string())?;
    let body = response.into_string().map_err(|error| error.to_string())?;
    let after = clock::utc_now_ms();
    let server = clock::parse_utc_ms(&body).ok_or_else(|| "bad time body".to_string())?;
    Ok(clock::measure(before, after, server))
}

fn resolve_base(role: &str) -> String {
    if role == "client" { client_base() } else { crate::config::api_base_url().to_string() }
}

#[cfg(windows)]
fn client_base() -> String {
    crate::config::public_api_base_url()
}

#[cfg(not(windows))]
fn client_base() -> String {
    crate::config::api_base_url().to_string()
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn sqf_string(value: &str) -> String {
    let mut out = String::from("\"");
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\"\""),
            '\n' | '\r' => out.push(' '),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
#[path = "upload_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "upload_status_tests.rs"]
mod upload_status_tests;

#[cfg(test)]
#[path = "upload_wake_tests.rs"]
mod upload_wake_tests;

#[cfg(test)]
#[path = "upload_retry_tests.rs"]
mod upload_retry_tests;
