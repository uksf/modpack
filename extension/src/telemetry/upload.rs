use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use super::clock;
use super::delivery::SealId;
use super::uploader::{Tick, Uploader};

const CLOCK_SAMPLES: u32 = 3;
const CLOCK_EVERY: Duration = Duration::from_secs(600);
const RETAIN_EVERY: Duration = Duration::from_secs(60);

#[derive(Clone)]
pub struct Config {
    pub root: PathBuf,
    pub base_url: String,
    pub role: String,
    pub server: String,
    pub slot: String,
    pub launch: String,
}

impl Config {
    pub const fn new() -> Self {
        Self { root: PathBuf::new(), base_url: String::new(), role: String::new(), server: String::new(), slot: String::new(), launch: String::new() }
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
}

static CONFIG: Mutex<Config> = Mutex::new(Config::new());
static PUBLISHED: Mutex<Published> = Mutex::new(Published { pending: 0, error: String::new(), auth_failed: false, token_missing: false, role: String::new() });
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
        return;
    }
    if std::thread::Builder::new().name("uksf-telemetry-retain".to_string()).spawn(retain_loop).is_err() {
        log::error!("telemetry retention thread failed to start");
    }
    if std::thread::Builder::new().name("uksf-telemetry-clock".to_string()).spawn(clock_loop).is_err() {
        log::error!("telemetry clock thread failed to start");
    }
}

fn retain_loop() {
    loop {
        let config = lock(&CONFIG).clone();
        if config.role == "client" && !config.root.as_os_str().is_empty() {
            super::retain::sweep(&config.root);
        }
        std::thread::sleep(RETAIN_EVERY);
    }
}

pub fn format_status(writer: &Writer, warning: &str) -> String {
    let (offset, rtt) = clock::snapshot();
    let published = lock(&PUBLISHED);
    let token_state = token_label(&published.role, writer.token == "stored", published.auth_failed, published.token_missing);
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
    run_with(|| lock(&CONFIG).clone(), || true);
}

fn run_with(config: impl Fn() -> Config, running: impl Fn() -> bool) {
    let mut uploader = Uploader::new(PathBuf::new()).gated();
    let mut pace = super::upload_pace::Pace::new(Instant::now());
    while running() {
        uploader.config = config();
        let now = Instant::now();
        let generation = super::wake::generation();
        let Some(tick) = super::upload_pace::service(&mut uploader, &mut pace, now, generation) else {
            park(&pace);
            continue;
        };
        if super::wake::generation() != generation {
            pace.missed(now);
        }
        publish(&uploader);
        if let Tick::Waiting(_) = tick {
            park(&pace);
        }
    }
}

fn park(pace: &super::upload_pace::Pace) {
    let wait = pace.deadline(Instant::now()).saturating_duration_since(Instant::now());
    if !wait.is_zero() {
        let _ = super::wake::wait(pace.seen(), wait);
    }
}

fn clock_loop() {
    let mut best: Option<(i64, u32)> = None;
    let mut taken = 0;
    loop {
        let base = lock(&CONFIG).base_url.clone();
        let pause = if base.is_empty() {
            Duration::from_secs(5)
        } else {
            match sample_clock(&base) {
                Ok(sample) => {
                    best = Some(clock::prefer(best, sample));
                    taken += 1;
                    if taken < CLOCK_SAMPLES {
                        Duration::from_millis(20)
                    } else {
                        if let Some((offset, rtt)) = best.take() {
                            clock::store(offset, rtt);
                        }
                        taken = 0;
                        CLOCK_EVERY
                    }
                }
                Err(error) => {
                    log::warn!("telemetry clock sample failed: {error}");
                    Duration::from_secs(5)
                }
            }
        };
        std::thread::sleep(pause);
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

#[cfg(test)]
#[path = "upload_hold_tests.rs"]
mod upload_hold_tests;

#[cfg(test)]
#[path = "upload_drain_tests.rs"]
mod upload_drain_tests;
