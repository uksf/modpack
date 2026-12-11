use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use super::clock;
use super::uploader::{self, Tick, Uploader};

const CLOCK_SAMPLES: u32 = 3;
const CLOCK_EVERY: Duration = Duration::from_secs(600);

struct Config {
    root: PathBuf,
    role: String,
    base_url: String,
    token: String,
    token_gen: u64,
    server: String,
    slot: String,
    launch: String,
    run: String,
    producer: String,
}

struct Snap {
    root: PathBuf,
    role: String,
    base_url: String,
    token: String,
    token_gen: u64,
    server: String,
    slot: String,
    launch: String,
    run: String,
    producer: String,
}

static CONFIG: Mutex<Config> = Mutex::new(Config {
    root: PathBuf::new(),
    role: String::new(),
    base_url: String::new(),
    token: String::new(),
    token_gen: 0,
    server: String::new(),
    slot: String::new(),
    launch: String::new(),
    run: String::new(),
    producer: String::new(),
});
static RECEIPT: Mutex<String> = Mutex::new(String::new());
static LAST_ERROR: Mutex<String> = Mutex::new(String::new());
static STARTED: AtomicBool = AtomicBool::new(false);
static PENDING: AtomicU64 = AtomicU64::new(0);
static AUTH_FAILED: AtomicBool = AtomicBool::new(false);

pub fn ensure_started(root: &std::path::Path, role: &str) {
    if let Ok(slot) = super::identity::for_role(role) {
        set_place(root, role, &slot, "", "");
        return;
    }
    {
        let mut config = lock(&CONFIG);
        config.root = root.to_path_buf();
        config.role = role.to_string();
        config.base_url = resolve_base(role);
    }
    start_thread();
}

pub fn set_place(root: &std::path::Path, role: &str, slot: &super::identity::Slot, run: &str, producer: &str) {
    {
        let mut config = lock(&CONFIG);
        config.root = root.to_path_buf();
        config.role = role.to_string();
        config.base_url = resolve_base(role);
        config.server = slot.server.clone();
        config.slot = slot.slot.clone();
        config.launch = slot.launch.clone();
        config.run = run.to_string();
        config.producer = producer.to_string();
    }
    start_thread();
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

pub fn set_token(raw: &str) {
    let trimmed = raw.trim();
    let token = trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed);
    let mut config = lock(&CONFIG);
    config.token = token.replace("\"\"", "\"");
    config.token_gen = config.token_gen.saturating_add(1);
    AUTH_FAILED.store(false, Ordering::Relaxed);
}

pub fn parse_timeout(raw: &str) -> Result<Duration, ()> {
    let trimmed = raw.trim();
    let text = trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed);
    text.parse::<u64>().map(Duration::from_millis).map_err(|_| ())
}

pub fn begin_flush(_timeout: Duration) {}

pub fn flush_label(_writer_state: &str) -> String {
    lock(&RECEIPT).clone()
}

pub fn format_status(state: &str, segments: u64, bytes: u64, sha: &str, rows: u64, dropped: u64) -> String {
    let (offset, rtt) = clock::snapshot();
    let error = lock(&LAST_ERROR).clone();
    let config = lock(&CONFIG);
    let token_state = uploader::token_label(&config.role, &config.token, AUTH_FAILED.load(Ordering::Relaxed));
    drop(config);
    format!(
        "[{},{},{},{},{},{},{},{},{},{},{}]",
        sqf_string(state),
        segments,
        bytes,
        sqf_string(sha),
        rows,
        dropped,
        PENDING.load(Ordering::Relaxed),
        sqf_string(&error),
        sqf_string(token_state),
        offset,
        rtt
    )
}

fn publish(uploader: &Uploader) {
    PENDING.store(uploader.pending, Ordering::Relaxed);
    *lock(&LAST_ERROR) = uploader.last_error().to_string();
    AUTH_FAILED.store(uploader.auth_failed, Ordering::Relaxed);
    if !uploader.delivery().is_empty() {
        *lock(&RECEIPT) = uploader.delivery().to_string();
    }
}

fn run() {
    let mut uploader = Uploader::production(PathBuf::new());
    let mut seen_gen = 0_u64;
    let mut clock_not_before = Instant::now();
    let mut burst_left = CLOCK_SAMPLES;
    let mut burst_best: Option<(i64, u32)> = None;
    loop {
        let snap = snapshot();
        uploader.root = snap.root.clone();
        uploader.role = snap.role;
        uploader.base_url = snap.base_url;
        uploader.server = snap.server.clone();
        uploader.slot = snap.slot.clone();
        uploader.launch = snap.launch.clone();
        if !snap.run.is_empty() && !snap.producer.is_empty() {
            let place = super::identity::Slot { server: snap.server, slot: snap.slot, launch: snap.launch };
            uploader.producer_dir = super::identity::producer_dir(&snap.root, &place, &snap.run, &snap.producer);
        }
        if snap.token_gen != seen_gen {
            seen_gen = snap.token_gen;
            uploader.token = snap.token;
            uploader.auth_failed = false;
            uploader.backoff_index = 0;
            uploader.not_before = Instant::now();
        }
        let now = Instant::now();
        if burst_left > 0 && now >= clock_not_before && !uploader.base_url.is_empty() {
            match sample_clock(&uploader.base_url) {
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
        let tick = uploader.tick(now);
        publish(&uploader);
        pause(tick);
    }
}

fn pause(tick: Tick) {
    let slice = Duration::from_millis(200);
    match tick {
        Tick::Waiting(until) => {
            let pause = until.saturating_duration_since(Instant::now()).min(slice);
            if !pause.is_zero() {
                std::thread::sleep(pause);
            }
        }
        Tick::Idle => std::thread::sleep(slice),
        Tick::Progress => std::thread::sleep(Duration::from_millis(20)),
    }
}

fn snapshot() -> Snap {
    let config = lock(&CONFIG);
    Snap {
        root: config.root.clone(),
        role: config.role.clone(),
        base_url: config.base_url.clone(),
        token: config.token.clone(),
        token_gen: config.token_gen,
        server: config.server.clone(),
        slot: config.slot.clone(),
        launch: config.launch.clone(),
        run: config.run.clone(),
        producer: config.producer.clone(),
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


