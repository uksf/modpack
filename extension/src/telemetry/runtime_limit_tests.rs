use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::uploader::Uploader;
use super::runtime_test::{clear_place, dropped, field, place, settle};
use super::upload::drain_fixture::failures;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-limit-{name}"))
}

fn slot(launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: "dedi".into(), launch: launch.into() }
}

fn limits() -> Limits {
    Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::from_secs(3600), block_age: Duration::ZERO, sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP }
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",15360.123,15860.5,1.25,0.1,0.2,0.3,4.5,0,0,"amov","STAND","",1]]"#)
}

#[test]
fn a_persistent_seal_fault_counts_outstanding_rows_and_stops() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("seal-fault");
    place(&root, "hc-31");
    let opened = super::open_ready("run-seal", "server");
    assert_eq!(opened, "ok", "{opened}");
    let slot_dir = identity::slot_dir(&root, &Slot { server: "srv".into(), slot: "hc-31".into(), launch: "launch-a".into() });
    fs::write(slot_dir.join("wire.hwm"), "nope").unwrap();
    assert_eq!(super::telemetry(crate::raw::Raw("[2026,12,11,3600,4]".into()), crate::raw::Raw(rows("one"))), "0");
    assert_eq!(super::telemetry(crate::raw::Raw("[2026,12,11,3600,4]".into()), crate::raw::Raw(rows("two"))), "0");
    assert_eq!(super::telemetry_seal(), "ok");
    let mut status = String::new();
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(3) {
        status = super::telemetry_status();
        if field(&status, 0) == "error" && dropped() == 2 {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    clear_place();
    assert_eq!(field(&status, 0), "error", "seal kept waiting: {status}");
    assert_eq!(dropped(), 2, "outstanding rows were not counted: {status}");
}

#[test]
fn a_retried_batch_counts_a_malformed_row_once() {
    let root = temp("gaps");
    let mut session = Session::open(&root, &identity::for_role("client").unwrap(), "run1", "1", "client", limits()).unwrap();
    super::layout::faults::deny(&root);
    let valid = rows("kept");
    let batch = format!("[{},\"bad\"]", &valid[1..valid.len() - 1]);
    let error = session.push("[2026,12,11,3600,4]", &batch).unwrap_err();
    super::layout::faults::allow(&root);
    assert!(disk::is_inventory(&error), "push was not inventory: {error}");
    session.poll(Instant::now()).unwrap();
    assert_eq!(session.dropped(), 1, "malformed row counted {}", session.dropped());
    session.seal().unwrap();
}

#[test]
fn maintenance_does_not_delete_a_token() {
    let root = temp("retain");
    let place_slot = slot("launch-retain");
    let dir = identity::producer_dir(&root, &place_slot, "run1", "9");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("upload.credential"), b"secret").unwrap();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place_slot);
    uploader.tick(Instant::now());
    assert!(dir.join("upload.credential").exists(), "maintenance deleted a token");
}

#[test]
fn writer_open_retires_a_released_token_only() {
    let root = temp("retire");
    let place_slot = slot("launch-retire");
    let stale = identity::producer_dir(&root, &place_slot, "run1", "8");
    fs::create_dir_all(&stale).unwrap();
    fs::write(stale.join("upload.credential"), b"old").unwrap();
    let kept = identity::producer_dir(&root, &place_slot, "run1", "3");
    fs::create_dir_all(&kept).unwrap();
    fs::write(kept.join("upload.credential"), b"keep").unwrap();
    fs::write(kept.join("000001.seg.gz"), b"x").unwrap();
    let live = identity::producer_dir(&root, &place_slot, "run1", "1");
    fs::create_dir_all(&live).unwrap();
    fs::write(live.join("upload.credential"), b"live").unwrap();
    Session::open(&root, &place_slot, "run1", "1", "server", limits()).unwrap().seal().unwrap();
    assert!(!stale.join("upload.credential").exists(), "released token survived writer open");
    assert!(kept.join("upload.credential").exists(), "token with a segment was deleted");
    assert!(live.join("upload.credential").exists(), "opening producer token was deleted");
}

#[test]
fn a_missing_client_token_stays_missing() {
    let root = temp("missing");
    let place_slot = Slot { server: String::new(), slot: "client".into(), launch: String::new() };
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place_slot);
    uploader.configure("client", "http://127.0.0.1:1");
    let dir = identity::producer_dir(&root, &place_slot, "run1", "2");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("000001.seg.gz"), b"bytes").unwrap();
    uploader.tick(Instant::now());
    let logged = failures(dir.display());
    assert_eq!(logged.len(), 1, "{logged:?}");
    assert!(logged[0].ends_with(": missing producer token"), "{logged:?}");
    assert!(uploader.launched().is_empty(), "a segment without a token was sent: {:?}", uploader.launched());
}

#[test]
fn explicit_launch_arguments_win() {
    if let Ok(dir) = std::env::var("UKSF_IDENTITY_PROBE") {
        let body = match super::identity::resolve() {
            Some(slot) => format!("{}\t{}\t{}", slot.server, slot.slot, slot.launch),
            None => "none".to_string(),
        };
        let _ = fs::write(Path::new(&dir).join("result"), body);
        std::process::exit(0);
    }
    let root = temp("identity");
    let probe = root.join("probe");
    fs::create_dir_all(&probe).unwrap();
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .arg("explicit_launch_arguments_win")
        .arg("--")
        .arg("-uksfTelemetryServer=srv")
        .arg("-uksfTelemetrySlot=hc-0")
        .arg("-uksfTelemetryLaunch=abc")
        .env("UKSF_IDENTITY_PROBE", &probe)
        .env("UKSF_TELEMETRY_SERVER", "stale")
        .env("UKSF_TELEMETRY_SLOT", "dedi")
        .env("UKSF_TELEMETRY_LAUNCH", "old")
        .output()
        .unwrap();
    let body = fs::read_to_string(probe.join("result")).unwrap_or_default();
    assert_eq!(body, "srv\thc-0\tabc", "child {:?} stderr {}", output.status.code(), String::from_utf8_lossy(&output.stderr));
}
