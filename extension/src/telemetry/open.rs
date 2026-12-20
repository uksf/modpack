use std::sync::atomic::Ordering;
use std::sync::Arc;

use crossbeam_channel::bounded;

use super::{identity, producer_id, writer, Runtime, Shared, WriterState, RUNTIME};

fn check_existing(guard: &std::sync::MutexGuard<'_, Option<Runtime>>, dir: &std::path::Path) -> Option<String> {
    let runtime = guard.as_ref()?;
    let state = runtime.shared.state_code();
    if runtime.dir == dir && state == WriterState::Open {
        return Some("ok".to_string());
    }
    if runtime.dir == dir && state == WriterState::Starting {
        return Some("pending".to_string());
    }
    if state != WriterState::Sealed && state != WriterState::Error {
        if state == WriterState::Open {
            runtime.shared.set_state(WriterState::Sealing);
            runtime.shared.seal.store(true, Ordering::Relaxed);
        }
        return Some("error: busy".to_string());
    }
    None
}

pub fn telemetry_open(run_id: crate::raw::Raw, producer_id: producer_id::ProducerId, role: crate::raw::Raw) -> String {
    let producer_name = producer_id.path_name();
    if !super::parse::safe_id(&run_id.0) || !super::parse::safe_id(&role.0) {
        return "error: invalid id".to_string();
    }
    let root = match super::root::resolve(&role.0) {
        Ok(root) => root,
        Err(error) => return format!("error: {error}"),
    };
    let slot = match identity::for_role(&role.0) {
        Ok(slot) => slot,
        Err(error) => return format!("error: {error}"),
    };
    let dir = identity::producer_dir(&root, &slot, &run_id.0, &producer_name);
    {
        let guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(reply) = check_existing(&guard, &dir) {
            return reply;
        }
    }
    let slot_dir = identity::slot_dir(&root, &slot);
    let lock = if super::owner::owns(&slot_dir) {
        None
    } else {
        match super::lock::SlotLock::acquire(&slot_dir) {
            Ok(lock) => Some(lock),
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => return "error: busy".to_string(),
            Err(error) => return format!("error: {error}"),
        }
    };
    let mut guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(reply) = check_existing(&guard, &dir) {
        return reply;
    }
    let runtime_id = super::NEXT_RUNTIME.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = bounded(super::CHANNEL_CAP);
    let shared = Arc::new(Shared::new());
    shared.set_state(WriterState::Starting);
    *guard = Some(Runtime { id: runtime_id, tx, shared: Arc::clone(&shared), dir });
    drop(guard);
    let start = writer::Start { root, slot, run: run_id.0, producer: producer_name, role: role.0, runtime_id, lock };
    std::thread::spawn(move || writer::writer_main(rx, start, shared));
    "pending".to_string()
}

#[cfg(test)]
#[path = "open_tests.rs"]
mod open_tests;
