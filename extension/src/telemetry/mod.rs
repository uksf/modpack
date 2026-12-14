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
mod uploader;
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
    final_seal: Mutex<Option<delivery::SealId>>,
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

pub fn telemetry_flush(_remaining_ms: Raw) -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "error: not open".to_string();
    };
    if runtime.shared.state() == "open" {
        runtime.shared.set_state("sealing");
        runtime.shared.seal.store(true, Ordering::Relaxed);
    }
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
