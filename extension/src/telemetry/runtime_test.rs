use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use super::{telemetry_open, telemetry_seal, telemetry_status};
use crate::util::lock;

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
    let guard = RuntimeGuard(lock(&LOCK));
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
    top_level(status).get(index).map(|field| field.trim_matches('"').to_string()).unwrap_or_default()
}

pub(crate) fn top_level(status: &str) -> Vec<String> {
    let inner = &status[1..status.len() - 1];
    let (mut fields, mut current, mut depth, mut quoted) = (Vec::new(), String::new(), 0, false);
    for ch in inner.chars() {
        match ch {
            '"' => quoted = !quoted,
            '[' if !quoted => depth += 1,
            ']' if !quoted => depth -= 1,
            ',' if !quoted && depth == 0 => {
                fields.push(std::mem::take(&mut current));
                continue;
            }
            _ => {}
        }
        current.push(ch);
    }
    fields.push(current);
    fields
}

pub(crate) fn token_state() -> String {
    field(&telemetry_status(), 2)
}

pub(crate) fn dropped() -> u64 {
    super::telemetry(crate::raw::Raw(String::new()), crate::raw::Raw("[]".into())).parse().unwrap()
}

pub(crate) fn final_sha(status: &str) -> String {
    field(&field(status, 1), 3)
}

pub(crate) fn install(id: u64, state: super::WriterState, tx: crossbeam_channel::Sender<super::Msg>) {
    let shared = Arc::new(super::Shared::new());
    shared.set_state(state);
    *lock(&super::RUNTIME) = Some(super::Runtime { id, tx, shared, dir: PathBuf::new() });
}

pub(crate) fn uninstall() {
    *lock(&super::RUNTIME) = None;
}
