use std::sync::Mutex;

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
    static LOCK: Mutex<()> = Mutex::new(());
    let guard = RuntimeGuard(LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner()));
    settle();
    guard
}

fn settle() {
    for _ in 0..160 {
        let status = telemetry_status();
        if status.contains("sealed") || status.contains("error") || status.contains("idle") {
            return;
        }
        if status.contains("\"open\"") {
            let _ = telemetry_seal();
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
}

impl Drop for RuntimeGuard {
    fn drop(&mut self) {
        let _held = &self.0;
        settle();
    }
}
