mod clock;
mod credential;
mod delivery;
mod disk;
mod format;
mod frames;
mod identity;
mod lock;
mod open;
mod owner;
mod parse;
mod producer_id;
mod publish;
mod queue;
mod retain;
mod row;
mod segno;
mod spool;
mod spool_types;
mod token;
mod upload;
mod uploader;
mod warn;
mod writer;

pub use open::telemetry_open;

pub use token::{telemetry_issue_token, telemetry_token_result};

#[cfg(test)]
#[path = "spool_tests.rs"]
mod spool_tests;

#[cfg(test)]
#[path = "fix_tests.rs"]
mod fix_tests;

#[cfg(test)]
#[path = "proof_writer_tests.rs"]
mod proof_writer_tests;

#[cfg(test)]
#[path = "f3_tests.rs"]
mod f3_tests;

#[cfg(test)]
#[path = "f4_tests.rs"]
mod f4_tests;

#[cfg(test)]
#[path = "f5_tests.rs"]
mod f5_tests;

#[cfg(test)]
#[path = "f5_boundary_tests.rs"]
mod f5_boundary_tests;

#[cfg(test)]
#[path = "f6_tests.rs"]
mod f6_tests;

#[cfg(test)]
#[path = "proof_upload_tests.rs"]
mod proof_upload_tests;

#[cfg(test)]
#[path = "parse_stamp_tests.rs"]
mod parse_stamp_tests;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use crossbeam_channel::{Sender, TrySendError};

use crate::raw::Raw;

const CHANNEL_CAP: usize = 256;

#[cfg(test)]
mod runtime_test;

#[cfg(test)]
pub(crate) use runtime_test::runtime_lock;

enum Msg {
    Batch { stamp: String, rows: String },
    Rotate,
}

struct Shared {
    dropped: AtomicU64,
    rows: AtomicU64,
    bytes: AtomicU64,
    segments: AtomicU64,
    max_arg: AtomicU64,
    seal: AtomicBool,
    state: Mutex<String>,
    sha: Mutex<String>,
}

impl Shared {
    fn new() -> Self {
        Self {
            dropped: AtomicU64::new(0),
            rows: AtomicU64::new(0),
            bytes: AtomicU64::new(0),
            segments: AtomicU64::new(0),
            max_arg: AtomicU64::new(0),
            seal: AtomicBool::new(false),
            state: Mutex::new("idle".to_string()),
            sha: Mutex::new(String::new()),
        }
    }

    fn set_state(&self, state: &str) {
        *self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = state.to_string();
    }

    fn state(&self) -> String {
        self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone()
    }
}

struct Runtime {
    id: u64,
    tx: Sender<Msg>,
    shared: Arc<Shared>,
    dir: PathBuf,
}

static NEXT_RUNTIME: AtomicU64 = AtomicU64::new(1);

static RUNTIME: Mutex<Option<Runtime>> = Mutex::new(None);

fn base_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("UKSF_TELEMETRY_DIR") && !dir.is_empty() {
        return PathBuf::from(dir);
    }
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|dir| dir.to_path_buf()))
        .unwrap_or_default()
        .join("uksf_telemetry")
}

fn drop_rows(shared: &Shared, rows: &str) -> String {
    shared.dropped.fetch_add(parse::count_top(rows), Ordering::Relaxed);
    shared.dropped.load(Ordering::Relaxed).to_string()
}

pub(super) fn flush_current() -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else { return delivery::flush_body() };
    let id = runtime.id;
    let state = runtime.shared.state();
    drop(guard);
    let body = delivery::flush_for(id);
    if !body.is_empty() || state == "open" || state == "sealing" {
        return body;
    }
    delivery::flush_body()
}

pub fn telemetry(stamp: Raw, rows: Raw) -> String {
    let bytes = (stamp.0.len() + rows.0.len()) as u64;
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "0".to_string();
    };
    runtime.shared.max_arg.fetch_max(bytes, Ordering::Relaxed);
    if runtime.shared.state() != "open" {
        return drop_rows(&runtime.shared, &rows.0);
    }
    match runtime.tx.try_send(Msg::Batch { stamp: stamp.0, rows: rows.0 }) {
        Ok(()) => runtime.shared.dropped.load(Ordering::Relaxed).to_string(),
        Err(TrySendError::Full(Msg::Batch { rows, .. }) | TrySendError::Disconnected(Msg::Batch { rows, .. })) => drop_rows(&runtime.shared, &rows),
        Err(_) => runtime.shared.dropped.load(Ordering::Relaxed).to_string(),
    }
}

pub fn telemetry_rotate() -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "error: not open".to_string();
    };
    if runtime.shared.state() != "open" {
        return format!("error: {}", runtime.shared.state());
    }
    match runtime.tx.try_send(Msg::Rotate) {
        Ok(()) => "ok".to_string(),
        Err(_) => "error: full".to_string(),
    }
}

pub fn telemetry_seal() -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "error: not open".to_string();
    };
    if runtime.shared.state() != "open" {
        return format!("error: {}", runtime.shared.state());
    }
    runtime.shared.set_state("sealing");
    runtime.shared.seal.store(true, Ordering::Relaxed);
    "ok".to_string()
}

pub fn telemetry_token(token: Raw) -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else { return "error: not open".to_string() };
    let trimmed = token.0.trim();
    let value = trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed).replace("\"\"", "\"");
    if credential::read(&runtime.dir).ok().as_deref() != Some(value.as_str()) && credential::write(&runtime.dir, &value).is_err() {
        return "error: token persistence".to_string();
    }
    upload::set_token(&token.0);
    "ok".to_string()
}

pub fn telemetry_flush(timeout_ms: Raw) -> String {
    let Ok(timeout) = upload::parse_timeout(&timeout_ms.0) else {
        return "error: invalid timeout".to_string();
    };
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "error: not open".to_string();
    };
    if runtime.shared.state() == "open" {
        runtime.shared.set_state("sealing");
        runtime.shared.seal.store(true, Ordering::Relaxed);
    }
    let state = runtime.shared.state();
    drop(guard);
    upload::begin_flush(timeout);
    upload::flush_label(&state)
}

pub fn telemetry_status() -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let (state, segments, bytes, sha, rows, dropped) = if let Some(runtime) = guard.as_ref() {
        let shared = &runtime.shared;
        (
            shared.state(),
            shared.segments.load(Ordering::Relaxed),
            shared.bytes.load(Ordering::Relaxed),
            shared.sha.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone(),
            shared.rows.load(Ordering::Relaxed),
            shared.dropped.load(Ordering::Relaxed),
        )
    } else {
        ("idle".to_string(), 0, 0, String::new(), 0, 0)
    };
    drop(guard);
    upload::format_status(&state, segments, bytes, &sha, rows, dropped, &warn::status_field())
}

fn publish(session: &spool::Session, shared: &Shared) {
    let (rows, bytes, segments) = session.snapshot();
    shared.rows.store(rows, Ordering::Relaxed);
    shared.bytes.store(bytes, Ordering::Relaxed);
    shared.segments.store(segments, Ordering::Relaxed);
}



