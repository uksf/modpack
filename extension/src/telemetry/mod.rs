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
mod state;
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
#[cfg(test)] #[path = "midnight_tests.rs"] mod midnight_tests;
#[cfg(test)] #[path = "final_seal_tests.rs"] mod final_seal_tests;
#[cfg(test)] #[path = "publication_tests.rs"] mod publication_tests;
#[cfg(test)] #[path = "isolation_tests.rs"] mod isolation_tests;
#[cfg(test)] #[path = "acknowledgement_tests.rs"] mod acknowledgement_tests;
#[cfg(test)] #[path = "admission_tests.rs"] mod admission_tests;
#[cfg(test)] pub(crate) mod receipt_server;
#[cfg(test)] #[path = "dropped_rows_tests.rs"] mod dropped_rows_tests;
#[cfg(test)] #[path = "credential_upload_tests.rs"] mod credential_upload_tests;

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use state::{Shared, WriterState};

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

struct Runtime {
    id: u64,
    tx: Sender<Msg>,
    shared: Arc<Shared>,
    dir: PathBuf,
}

static NEXT_RUNTIME: AtomicU64 = AtomicU64::new(1);

static RUNTIME: Mutex<Option<Runtime>> = Mutex::new(None);

fn drop_rows(shared: &Shared, rows: &str) -> String {
    shared.dropped.fetch_add(frames::unprocessed(rows), Ordering::Relaxed);
    shared.dropped.load(Ordering::Relaxed).to_string()
}

pub fn telemetry(stamp: Raw, rows: Raw) -> String {
    let shared = {
        let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(runtime) = guard.as_ref() else {
            return "0".to_string();
        };
        if runtime.shared.state_code() != WriterState::Open {
            Arc::clone(&runtime.shared)
        } else {
            match runtime.tx.try_send(Msg::Batch { stamp: stamp.0, rows: rows.0 }) {
                Ok(()) => return runtime.shared.dropped.load(Ordering::Relaxed).to_string(),
                Err(TrySendError::Full(Msg::Batch { rows, .. }) | TrySendError::Disconnected(Msg::Batch { rows, .. })) => {
                    let shared = Arc::clone(&runtime.shared);
                    drop(guard);
                    return drop_rows(&shared, &rows);
                }
                Err(TrySendError::Full(Msg::Rotate) | TrySendError::Disconnected(Msg::Rotate)) => {
                    return runtime.shared.dropped.load(Ordering::Relaxed).to_string();
                }
            }
        }
    };
    drop_rows(&shared, &rows.0)
}

pub fn telemetry_rotate() -> String {
    let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(runtime) = guard.as_ref() else {
        return "error: not open".to_string();
    };
    if runtime.shared.state_code() != WriterState::Open {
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
    if value.is_empty() {
        return "error: empty token".to_string();
    }
    let upload_url = {
        let mut token_state = runtime.shared.token.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if *token_state == "pending" {
            return "pending".to_string();
        }
        let Some(upload_url) = credential::issuer(&unquote(&upload_url.0)) else {
            *token_state = "failed";
            return "error: invalid upload url".to_string();
        };
        *token_state = "pending";
        upload_url
    };
    let (dir, shared) = (runtime.dir.clone(), Arc::clone(&runtime.shared));
    drop(guard);
    std::thread::spawn(move || store_token(&dir, &upload_url, &value, &shared));
    "pending".to_string()
}

fn unquote(raw: &str) -> String {
    let trimmed = raw.trim();
    trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed).replace("\"\"", "\"")
}

fn store_token(dir: &std::path::Path, upload_url: &str, value: &str, shared: &Shared) {
    #[cfg(test)]
    credential::hold(dir);
    let stored = credential::publish(dir, upload_url, value).inspect_err(|error| log::error!("telemetry credential persistence failed for {}: {error}", dir.display())).is_ok();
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
        state: shared.state().to_string(),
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
