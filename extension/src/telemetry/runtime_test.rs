use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use super::{telemetry_open, telemetry_seal, telemetry_status};

pub(crate) fn open_ready(run: &str, role: &str) -> String {
    let opened = telemetry_open(crate::raw::Raw(run.into()), super::producer_id::ProducerId(1), crate::raw::Raw(role.into()));
    if opened != "pending" {
        return opened;
    }
    for _ in 0..400 {
        let status = telemetry_status();
        let state = status.trim_start_matches("[\"").split('"').next().unwrap_or("").to_string();
        if state == "open" {
            return "ok".to_string();
        }
        if state != "starting" {
            return format!("error: {state}");
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
    "error: still starting".to_string()
}

pub(crate) struct RuntimeGuard(std::sync::MutexGuard<'static, ()>);

pub(crate) fn runtime_lock() -> RuntimeGuard {
    crate::test_log::install();
    static LOCK: Mutex<()> = Mutex::new(());
    let guard = RuntimeGuard(LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner()));
    settle();
    super::delivery::bind_runtime(0, "", "");
    guard
}

pub(crate) fn settle() {
    for _ in 0..160 {
        let state = field(&telemetry_status(), 0);
        if matches!(state.as_str(), "sealed" | "error" | "idle") {
            return;
        }
        if state == "open" {
            let _ = telemetry_seal();
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
}

impl Drop for RuntimeGuard {
    fn drop(&mut self) {
        let _held = &self.0;
        settle();
        super::delivery::bind_runtime(0, "", "");
    }
}

pub(crate) fn place(root: &Path, slot: &str) {
    place_launch(root, slot, "launch-a");
}

pub(crate) fn place_launch(root: &Path, slot: &str, launch: &str) {
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", slot);
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", launch);
    }
}

pub(crate) fn clear_place() {
    unsafe {
        std::env::remove_var("UKSF_TELEMETRY_DIR");
        std::env::remove_var("UKSF_TELEMETRY_SERVER");
        std::env::remove_var("UKSF_TELEMETRY_SLOT");
        std::env::remove_var("UKSF_TELEMETRY_LAUNCH");
    }
}

pub(crate) fn field(status: &str, index: usize) -> String {
    status.trim_start_matches('[').trim_end_matches(']').split(',').nth(index).unwrap_or("").trim_matches('"').to_string()
}

pub(crate) fn token_state() -> String {
    telemetry_status().trim_end_matches(']').rsplit(',').next().unwrap_or("").trim_matches('"').to_string()
}

pub(crate) fn install(id: u64, state: super::WriterState, tx: crossbeam_channel::Sender<super::Msg>) {
    let shared = Arc::new(super::Shared::new());
    shared.set_state(state);
    *super::RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(super::Runtime { id, tx, shared, dir: PathBuf::new() });
}

pub(crate) fn uninstall() {
    *super::RUNTIME.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
}
