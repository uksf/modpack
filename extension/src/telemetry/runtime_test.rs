use std::sync::Mutex;

use super::{telemetry_seal, telemetry_status};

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
