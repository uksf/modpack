mod clock;
mod credential;
mod disk;
mod format;
mod frames;
mod identity;
mod lock;
mod parse;
mod producer_id;
mod queue;
mod retain;
mod row;
mod spool;
mod spool_types;
mod token;
mod upload;
mod uploader;
mod writer;

pub use token::{telemetry_issue_token, telemetry_token_result};

#[cfg(test)]
#[path = "spool_tests.rs"]
mod spool_tests;

#[cfg(test)]
#[path = "parse_stamp_tests.rs"]
mod parse_stamp_tests;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crossbeam_channel::{bounded, Receiver, Sender, TrySendError};

use crate::raw::Raw;

const CHANNEL_CAP: usize = 256;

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
    tx: Sender<Msg>,
    shared: Arc<Shared>,
    dir: PathBuf,
}

static RUNTIME: Mutex<Option<Runtime>> = Mutex::new(None);

fn base_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("UKSF_TELEMETRY_DIR") {
        if !dir.is_empty() {
            return PathBuf::from(dir);
        }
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

pub fn telemetry_open(run_id: Raw, producer_id: producer_id::ProducerId, role: Raw) -> String {
    let producer_name = producer_id.path_name();
    if !parse::safe_id(&run_id.0) || !parse::safe_id(&role.0) {
        return "error: invalid id".to_string();
    }
    let root = base_dir();
    let slot = match identity::for_role(&role.0) {
        Ok(slot) => slot,
        Err(error) => return format!("error: {error}"),
    };
    upload::set_place(&root, &role.0, &slot, &run_id.0, &producer_name);
    let dir = identity::producer_dir(&root, &slot, &run_id.0, &producer_name);
    let mut guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(runtime) = guard.as_ref() {
        let state = runtime.shared.state();
        if runtime.dir == dir && state == "open" {
            return "ok".to_string();
        }
        if runtime.dir == dir && state == "sealing" {
            return "error: busy".to_string();
        }
        runtime.shared.seal.store(true, Ordering::Relaxed);
    }
    let (tx, rx) = bounded(CHANNEL_CAP);
    let (ready_tx, ready_rx) = bounded(1);
    let shared = Arc::new(Shared::new());
    let thread_shared = Arc::clone(&shared);
    let thread_root = root;
    let thread_slot = slot;
    let run = run_id.0.clone();
    let producer = producer_name;
    let role_name = role.0.clone();
    std::thread::spawn(move || writer::writer_main(rx, thread_root, thread_slot, run, producer, role_name, thread_shared, ready_tx));
    match ready_rx.recv_timeout(Duration::from_secs(10)) {
        Ok(Ok(())) => {
            *guard = Some(Runtime { tx, shared, dir });
            "ok".to_string()
        }
        Ok(Err(error)) => format!("error: {error}"),
        Err(_) => "error: timeout".to_string(),
    }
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
    if credential::read(&runtime.dir).ok().as_deref() != Some(value.as_str()) {
        if credential::write(&runtime.dir, &value).is_err() {
            return "error: token persistence".to_string();
        }
    }
    upload::set_token(&token.0);
    "ok".to_string()
}

#[cfg(windows)]
pub fn start_client_recovery() {
    upload::ensure_started(&base_dir(), "client");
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
    upload::format_status(&state, segments, bytes, &sha, rows, dropped)
}

fn publish(session: &spool::Session, shared: &Shared) {
    let (rows, bytes, segments) = session.snapshot();
    shared.rows.store(rows, Ordering::Relaxed);
    shared.bytes.store(bytes, Ordering::Relaxed);
    shared.segments.store(segments, Ordering::Relaxed);
}


fn enqueue(tx: &Sender<Msg>, stamp: String, rows: String) -> Result<(), u64> {
    match tx.try_send(Msg::Batch { stamp, rows: rows.clone() }) {
        Ok(()) => Ok(()),
        Err(TrySendError::Full(_) | TrySendError::Disconnected(_)) => Err(parse::count_top(&rows)),
    }
}
