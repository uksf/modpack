use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, MutexGuard};

use super::clock;
use super::delivery::SealId;
use super::uploader::Uploader;

#[path = "upload_workers.rs"]
mod workers;

#[cfg(test)]
pub use workers::nudge_retention;
#[cfg(test)]
use workers::{clock_pending, launch_workers};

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

#[cfg(test)]
pub fn workers_started() -> bool {
    STARTED.load(std::sync::atomic::Ordering::Acquire)
}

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
    workers::start_thread();
    super::wake::signal();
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
#[path = "upload_address_tests.rs"]
mod upload_address_tests;

#[cfg(test)]
#[path = "upload_log_tests.rs"]
mod upload_log_tests;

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

#[cfg(test)]
#[path = "upload_drain_backlog_tests.rs"]
mod upload_drain_backlog_tests;

#[cfg(test)]
#[path = "upload_flight_tests.rs"]
mod upload_flight_tests;

#[cfg(test)]
#[path = "drain_fixture.rs"]
pub(super) mod drain_fixture;
