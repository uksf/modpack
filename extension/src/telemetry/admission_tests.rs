use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::identity::{self, Slot};

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-admission-{name}"))
}

fn place(root: &Path, slot: &str) {
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", slot);
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
}

fn clear_place() {
    unsafe {
        std::env::remove_var("UKSF_TELEMETRY_DIR");
        std::env::remove_var("UKSF_TELEMETRY_SERVER");
        std::env::remove_var("UKSF_TELEMETRY_SLOT");
        std::env::remove_var("UKSF_TELEMETRY_LAUNCH");
    }
}

fn state() -> String {
    super::telemetry_status().trim_start_matches("[\"").split('"').next().unwrap_or("").to_string()
}

fn token_state() -> String {
    super::telemetry_status().trim_end_matches(']').rsplit(',').next().unwrap_or("").trim_matches('"').to_string()
}

fn open(run: &str, role: &str) -> (String, Duration) {
    let started = Instant::now();
    let result = super::telemetry_open(crate::raw::Raw(run.into()), super::producer_id::ProducerId(1), crate::raw::Raw(role.into()));
    (result, started.elapsed())
}

fn settle_states(limit: Duration) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    let started = Instant::now();
    while started.elapsed() < limit {
        let now = state();
        if seen.last() != Some(&now) {
            seen.push(now.clone());
        }
        if now != "starting" {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    seen
}

fn seal_and_wait() {
    assert_eq!(super::telemetry_seal(), "ok");
    let started = Instant::now();
    while state() != "sealed" && state() != "error" && started.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(10));
    }
}

fn held_open_is_pending_then_opens_once(role: &str, slot: &str) {
    let root = temp(&format!("hold-{slot}"));
    place(&root, slot);
    let place_slot = Slot { server: "srv".into(), slot: slot.into(), launch: "launch-a".into() };
    let scope: PathBuf = if role == "client" { root.to_path_buf() } else { identity::launch_dir(&root, &place_slot) };
    fs::create_dir_all(&scope).unwrap();
    fs::write(scope.join("hold-recovery"), b"hold").unwrap();
    let (first, took) = open("run-hold", role);
    std::thread::sleep(Duration::from_millis(300));
    let held = state();
    let (again, _) = open("run-hold", role);
    fs::remove_file(scope.join("hold-recovery")).unwrap();
    let states = settle_states(Duration::from_secs(5));
    let (reopened, _) = open("run-hold", role);
    seal_and_wait();
    clear_place();
    assert_eq!(first, "pending", "{role} open waited on recovery: {first}");
    assert!(took < Duration::from_millis(150), "{role} open blocked for {took:?}");
    assert_eq!(held, "starting", "{role} writer left starting while recovery was held");
    assert_eq!(again, "pending", "{role} repeated open while starting: {again}");
    assert_eq!(states, ["starting", "open"], "{role} readiness did not resolve to open exactly once: {states:?}");
    assert_eq!(reopened, "ok", "{role} open after ready: {reopened}");
}

#[test]
fn a_held_recovery_answers_pending_then_opens_once_for_each_role() {
    let _runtime = super::runtime_lock();
    held_open_is_pending_then_opens_once("server", "dedi");
    held_open_is_pending_then_opens_once("hc", "hc-41");
    held_open_is_pending_then_opens_once("client", "client");
}

#[test]
fn a_held_token_write_answers_pending_and_stores_after_seal() {
    let _runtime = super::runtime_lock();
    let root = temp("token");
    place(&root, "client");
    let (opened, _) = open("run-token", "client");
    let opened_state = settle_states(Duration::from_secs(5));
    let dir = identity::producer_dir(&root, &identity::for_role("client").unwrap(), "run-token", "1");
    let before = token_state();
    seal_and_wait();
    let sealed = state();
    fs::write(dir.join("hold-token"), b"hold").unwrap();
    let started = Instant::now();
    let answer = super::telemetry_token(crate::raw::Raw("\"secret-token\"".into()), crate::raw::Raw("\"https://api.example\"".into()));
    let took = started.elapsed();
    std::thread::sleep(Duration::from_millis(300));
    let held = token_state();
    let file_while_held = dir.join("upload.credential").exists();
    let repeated = super::telemetry_token(crate::raw::Raw("\"secret-token\"".into()), crate::raw::Raw("\"https://api.example\"".into()));
    fs::remove_file(dir.join("hold-token")).unwrap();
    let started = Instant::now();
    while token_state() == "pending" && started.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(10));
    }
    let after = token_state();
    let stored = fs::read_to_string(dir.join("upload.credential")).unwrap_or_default();
    clear_place();
    assert_eq!(opened, "pending", "{opened}");
    assert_eq!(opened_state.last().map(String::as_str), Some("open"), "{opened_state:?}");
    assert_eq!(sealed, "sealed");
    assert_eq!(before, "none");
    assert_eq!(answer, "pending", "token call waited on persistence: {answer}");
    assert!(took < Duration::from_millis(150), "token call blocked for {took:?}");
    assert_eq!(held, "pending", "token reported before persistence");
    assert!(!file_while_held, "token file written while held");
    assert_eq!(repeated, "pending");
    assert_eq!(after, "stored", "token did not reach stored");
    assert_eq!(stored, "https://api.example\nsecret-token");
}

#[test]
fn a_refused_token_write_reports_failed() {
    let _runtime = super::runtime_lock();
    let root = temp("token-fail");
    place(&root, "dedi");
    let (opened, _) = open("run-token-fail", "server");
    let opened_state = settle_states(Duration::from_secs(5));
    let place_slot = identity::for_role("server").unwrap();
    let dir = identity::producer_dir(&root, &place_slot, "run-token-fail", "1");
    fs::write(dir.join("upload.token"), b"other-token").unwrap();
    let answer = super::telemetry_token(crate::raw::Raw("secret-token".into()), crate::raw::Raw("https://api.example".into()));
    let started = Instant::now();
    while token_state() == "pending" && started.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(10));
    }
    let after = token_state();
    seal_and_wait();
    clear_place();
    assert_eq!(opened, "pending", "{opened}");
    assert_eq!(opened_state.last().map(String::as_str), Some("open"), "{opened_state:?}");
    assert_eq!(answer, "pending", "{answer}");
    assert_eq!(after, "failed", "a refused token write was reported as {after}");
}
