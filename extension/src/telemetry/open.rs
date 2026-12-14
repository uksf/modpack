use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;

use crossbeam_channel::bounded;

use super::{identity, producer_id, writer, Runtime, Shared, RUNTIME};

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
    let mut guard = RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(runtime) = guard.as_ref() {
        let state = runtime.shared.state();
        if runtime.dir == dir && state == "open" {
            return "ok".to_string();
        }
        if state != "sealed" && state != "error" {
            if state == "open" {
                runtime.shared.set_state("sealing");
                runtime.shared.seal.store(true, Ordering::Relaxed);
            }
            return "error: busy".to_string();
        }
    }
    let runtime_id = super::NEXT_RUNTIME.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = bounded(super::CHANNEL_CAP);
    let (ready_tx, ready_rx) = bounded(1);
    let shared = Arc::new(Shared::new());
    shared.set_state("starting");
    let timeout = open_timeout(&identity::slot_dir(&root, &slot));
    *guard = Some(Runtime { id: runtime_id, tx, shared: Arc::clone(&shared), dir });
    drop(guard);
    let thread_shared = Arc::clone(&shared);
    let start = writer::Start { root, slot, run: run_id.0, producer: producer_name, role: role.0, runtime_id };
    std::thread::spawn(move || writer::writer_main(rx, start, thread_shared, ready_tx));
    match ready_rx.recv_timeout(timeout) {
        Ok(Ok(())) => "ok".to_string(),
        Ok(Err(error)) => reported(&error),
        Err(_) => "error: timeout".to_string(),
    }
}

fn reported(error: &str) -> String {
    if error == "slot locked" {
        return "error: busy".to_string();
    }
    format!("error: {error}")
}

#[cfg(test)]
#[path = "open_tests.rs"]
mod open_tests;

fn open_timeout(slot_dir: &std::path::Path) -> Duration {
    #[cfg(test)]
    {
        if slot_dir.join("hold-recovery").exists() {
            return Duration::from_millis(200);
        }
    }
    #[cfg(not(test))]
    let _ = slot_dir;
    Duration::from_secs(10)
}
