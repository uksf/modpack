mod clock;
mod credential;
mod delivery;
mod disk;
mod format;
mod frames;
mod identity;
mod layout;
mod lock;
mod open;
mod owner;
mod parse;
mod producer_id;
mod publish;
mod queue;
mod retain;
mod root;
mod seal_file;
mod row;
mod segno;
mod spool;
mod spool_types;
mod token;
mod upload;
mod upload_pace;
mod uploader;
mod wake;
mod warn;
mod writer;

pub use open::telemetry_open;

pub use token::{telemetry_issue_token, telemetry_token_result};
#[cfg(test)] #[path = "spool_tests.rs"] mod spool_tests;
#[cfg(test)] #[path = "spool_fault_tests.rs"] mod spool_fault_tests;
#[cfg(test)] #[path = "writer_lock_tests.rs"] mod writer_lock_tests;
#[cfg(test)] #[path = "runtime_tests.rs"] mod runtime_tests;
#[cfg(test)] #[path = "runtime_limit_tests.rs"] mod runtime_limit_tests;
#[cfg(test)] #[path = "refusal_tests.rs"] mod refusal_tests;
#[cfg(test)] #[path = "torn_write_tests.rs"] mod torn_write_tests;
#[cfg(test)] #[path = "partial_write_tests.rs"] mod partial_write_tests;
#[cfg(test)] #[path = "upload_discovery_tests.rs"] mod upload_discovery_tests;
#[cfg(test)] #[path = "parse_stamp_tests.rs"] mod parse_stamp_tests;
#[cfg(test)] #[path = "ownership_tests.rs"] mod ownership_tests;
#[cfg(test)] #[path = "capacity_tests.rs"] mod capacity_tests;
#[cfg(test)] #[path = "receipt_api_tests.rs"] mod receipt_api_tests;
#[cfg(test)] #[path = "midnight_tests.rs"] mod midnight_tests;
#[cfg(test)] #[path = "final_seal_tests.rs"] mod final_seal_tests;
#[cfg(test)] #[path = "publication_tests.rs"] mod publication_tests;
#[cfg(test)] #[path = "isolation_tests.rs"] mod isolation_tests;
#[cfg(test)] #[path = "acknowledgement_tests.rs"] mod acknowledgement_tests;
#[cfg(test)] #[path = "admission_tests.rs"] mod admission_tests;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use crossbeam_channel::{Sender, TrySendError};

use crate::raw::Raw;

const CHANNEL_CAP: usize = 256;

#[cfg(test)]
mod runtime_test;

#[cfg(test)]
pub(crate) use runtime_test::{open_ready, runtime_lock};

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
    final_seal: Mutex<Option<delivery::SealId>>,
    token: Mutex<&'static str>,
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
            final_seal: Mutex::new(None),
            token: Mutex::new("none"),
        }
    }

    fn set_state(&self, state: &str) {
        *self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = state.to_string();
    }

    fn state(&self) -> String {
        self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone()
    }

    fn request_seal(&self) -> Result<(), String> {
        let mut state = self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        match state.as_str() {
            "open" => *state = "sealing".to_string(),
            "starting" => {}
            other => return Err(other.to_string()),
        }
        self.seal.store(true, Ordering::Relaxed);
        Ok(())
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

fn drop_rows(shared: &Shared, rows: &str) -> String {
    shared.dropped.fetch_add(parse::count_top(rows), Ordering::Relaxed);
    shared.dropped.load(Ordering::Relaxed).to_string()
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
    match runtime.shared.request_seal() {
        Ok(()) => "ok".to_string(),
        Err(state) => format!("error: {state}"),
    }
}

pub fn telemetry_token(token: Raw, upload_url: Raw) -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else { return "error: not open".to_string() };
    let state = runtime.shared.state();
    if state == "starting" || state == "error" {
        return format!("error: {state}");
    }
    let value = unquote(&token.0);
    let upload_url = Some(unquote(&upload_url.0)).filter(|url| url.starts_with("https://") || url.starts_with("http://"));
    if value.is_empty() {
        return "error: empty token".to_string();
    }
    {
        let mut token_state = runtime.shared.token.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if *token_state == "pending" {
            return "pending".to_string();
        }
        *token_state = "pending";
    }
    let (id, dir, shared) = (runtime.id, runtime.dir.clone(), Arc::clone(&runtime.shared));
    drop(guard);
    std::thread::spawn(move || store_token(id, &dir, &value, upload_url.as_deref(), &shared));
    "pending".to_string()
}

fn unquote(raw: &str) -> String {
    let trimmed = raw.trim();
    trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed).replace("\"\"", "\"")
}

fn store_token(id: u64, dir: &std::path::Path, value: &str, upload_url: Option<&str>, shared: &Shared) {
    #[cfg(test)]
    credential::hold(dir);
    if let Some(url) = upload_url && credential::read_url(dir).as_deref() != Some(url.trim_end_matches('/')) {
        let _ = credential::write_url(dir, url).inspect_err(|error| log::error!("telemetry upload url persistence failed for {}: {error}", dir.display()));
    }
    let stored = credential::read(dir).ok().as_deref() == Some(value)
        || credential::write(dir, value).inspect_err(|error| log::error!("telemetry token persistence failed for {}: {error}", dir.display())).is_ok();
    if stored && RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).as_ref().is_some_and(|runtime| runtime.id == id) {
        upload::set_token(value);
    }
    *shared.token.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = if stored { "stored" } else { "failed" };
}

pub fn telemetry_flush(_remaining_ms: Raw) -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "error: not open".to_string();
    };
    let _ = runtime.shared.request_seal();
    delivery::receipt_for(runtime.id)
}

pub fn telemetry_status() -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return upload::format_status(&upload::Writer::idle(), &warn::status_field());
    };
    let shared = &runtime.shared;
    let writer = upload::Writer {
        state: shared.state(),
        segments: shared.segments.load(Ordering::Relaxed),
        bytes: shared.bytes.load(Ordering::Relaxed),
        sha: shared.sha.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone(),
        rows: shared.rows.load(Ordering::Relaxed),
        dropped: shared.dropped.load(Ordering::Relaxed),
        final_seal: shared.final_seal.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone(),
        token: *shared.token.lock().unwrap_or_else(|poisoned| poisoned.into_inner()),
    };
    drop(guard);
    upload::format_status(&writer, &warn::status_field())
}

fn publish(session: &spool::Session, shared: &Shared) {
    let (rows, bytes, segments) = session.snapshot();
    shared.rows.store(rows, Ordering::Relaxed);
    shared.bytes.store(bytes, Ordering::Relaxed);
    shared.segments.store(segments, Ordering::Relaxed);
}
