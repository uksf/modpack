use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::uploader::Uploader;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-f4-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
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

fn settle() {
    for _ in 0..160 {
        let status = super::telemetry_status();
        if status.contains("sealed") || status.contains("error") || status.contains("idle") {
            return;
        }
        if status.contains("open") {
            let _ = super::telemetry_seal();
        }
        std::thread::sleep(Duration::from_millis(25));
    }
}

fn place(root: &Path, name: &str) {
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", name);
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

fn field(status: &str, index: usize) -> String {
    status.trim_start_matches('[').trim_end_matches(']').split(',').nth(index).unwrap_or("").trim_matches('"').to_string()
}

fn deny_list(dir: &Path) {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").expect("USERNAME");
        let status = std::process::Command::new("icacls").arg(dir).arg("/deny").arg(format!("{user}:(RD)")).status().unwrap();
        assert!(status.success(), "icacls deny");
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0)).unwrap();
    }
}

fn allow_list(dir: &Path) {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").expect("USERNAME");
        let _ = std::process::Command::new("icacls").arg(dir).arg("/remove:d").arg(user).status();
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o755));
    }
}

#[test]
fn a_persistent_seal_fault_counts_outstanding_rows_and_stops() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("seal-fault");
    place(&root, "hc-31");
    let opened = super::telemetry_open(crate::raw::Raw("run-seal".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    let blocked = identity::slot_dir(&root, &Slot { server: "srv".into(), slot: "hc-31".into(), launch: "launch-a".into() }).join("blocked");
    fs::create_dir(&blocked).unwrap();
    deny_list(&blocked);
    assert_eq!(super::telemetry(crate::raw::Raw("[1,2,3,4]".into()), crate::raw::Raw(rows("one"))), "0");
    assert_eq!(super::telemetry(crate::raw::Raw("[1,2,3,4]".into()), crate::raw::Raw(rows("two"))), "0");
    assert_eq!(super::telemetry_seal(), "ok");
    let mut status = String::new();
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(3) {
        status = super::telemetry_status();
        if field(&status, 0) == "error" && field(&status, 5) == "2" {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    allow_list(&blocked);
    let _ = fs::remove_dir(&blocked);
    clear_place();
    assert_eq!(field(&status, 0), "error", "seal kept waiting: {status}");
    assert_eq!(field(&status, 5), "2", "outstanding rows were not counted: {status}");
}

#[test]
fn a_timed_out_opener_stays_busy() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("open-timeout");
    let place_slot = Slot { server: "srv".into(), slot: "hc-32".into(), launch: "launch-a".into() };
    let slot_dir = identity::slot_dir(&root, &place_slot);
    fs::create_dir_all(&slot_dir).unwrap();
    fs::write(slot_dir.join("hold-recovery"), b"hold").unwrap();
    place(&root, "hc-32");
    let (first_tx, first_rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let result = super::telemetry_open(crate::raw::Raw("run-hold".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
        let _ = first_tx.send(result);
    });
    std::thread::sleep(Duration::from_millis(400));
    let (second_tx, second_rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let result = super::telemetry_open(crate::raw::Raw("run-hold".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
        let _ = second_tx.send(result);
    });
    let second = second_rx.recv_timeout(Duration::from_secs(1));
    let _ = fs::remove_file(slot_dir.join("hold-recovery"));
    let first = first_rx.recv_timeout(Duration::from_secs(2));
    settle();
    clear_place();
    assert_eq!(first.as_ref().ok(), Some(&"error: timeout".to_string()), "recovery hold did not time out the opener: {first:?}");
    assert_eq!(second.as_ref().ok(), Some(&"error: busy".to_string()), "timed-out opener was not registered: {second:?}");
}

#[test]
fn a_retried_batch_counts_a_malformed_row_once() {
    let root = temp("gaps");
    let place_slot = slot("launch-gap");
    let mut session = Session::open(&root, &place_slot, "run1", "1", "server", limits()).unwrap();
    let blocked = identity::slot_dir(&root, &place_slot).join("blocked");
    fs::create_dir(&blocked).unwrap();
    deny_list(&blocked);
    let valid = rows("kept");
    let batch = format!("[{},\"bad\"]", &valid[1..valid.len() - 1]);
    let error = session.push("[1,2,3,4]", &batch).unwrap_err();
    allow_list(&blocked);
    let _ = fs::remove_dir(&blocked);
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
    fs::write(dir.join("upload.token"), b"secret").unwrap();
    super::retain::pass(&root, &identity::slot_dir(&root, &place_slot), HOST_CAP, SystemTime::now()).unwrap();
    assert!(dir.join("upload.token").exists(), "maintenance deleted a token");
}

#[test]
fn writer_open_retires_a_released_token_only() {
    let root = temp("retire");
    let place_slot = slot("launch-retire");
    let stale = identity::producer_dir(&root, &place_slot, "run1", "8");
    fs::create_dir_all(&stale).unwrap();
    fs::write(stale.join("upload.token"), b"old").unwrap();
    let kept = identity::producer_dir(&root, &place_slot, "run1", "3");
    fs::create_dir_all(&kept).unwrap();
    fs::write(kept.join("upload.token"), b"keep").unwrap();
    fs::write(kept.join("000001.seg.gz"), b"x").unwrap();
    let live = identity::producer_dir(&root, &place_slot, "run1", "1");
    fs::create_dir_all(&live).unwrap();
    fs::write(live.join("upload.token"), b"live").unwrap();
    Session::open(&root, &place_slot, "run1", "1", "server", limits()).unwrap().seal().unwrap();
    assert!(!stale.join("upload.token").exists(), "released token survived writer open");
    assert!(kept.join("upload.token").exists(), "token with a segment was deleted");
    assert!(live.join("upload.token").exists(), "opening producer token was deleted");
}

#[test]
fn a_missing_client_token_stays_missing() {
    let root = temp("missing");
    let place_slot = slot("launch-missing");
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &place_slot, "run1", "2");
    uploader.configure("client", "http://127.0.0.1:1", "memory-token");
    let dir = identity::producer_dir(&root, &place_slot, "run1", "2");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("000001.seg.gz"), b"bytes").unwrap();
    uploader.tick(Instant::now());
    assert_eq!(uploader.last_error(), "missing producer token", "missing token became {}", uploader.last_error());
    fs::remove_file(dir.join("000001.seg.gz")).unwrap();
    uploader.tick(Instant::now());
    assert_eq!(uploader.last_error(), "", "departed job kept {}", uploader.last_error());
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

#[test]
fn an_exhausted_producer_warns_once_with_its_limit() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("limit");
    place(&root, "hc-33");
    let opened = super::telemetry_open(crate::raw::Raw("run-limit".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    let dir = identity::producer_dir(&root, &Slot { server: "srv".into(), slot: "hc-33".into(), launch: "launch-a".into() }, "run-limit", "1");
    fs::write(dir.join("seg.hwm"), "999999").unwrap();
    let _ = super::telemetry(crate::raw::Raw("[1,2,3,4]".into()), crate::raw::Raw(rows("overflow")));
    let wanted = "segment limit run=run-limit producer=1 limit=999999";
    let mut status = String::new();
    for _ in 0..80 {
        status = super::telemetry_status();
        if status.contains(wanted) {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    let _ = super::telemetry_seal();
    clear_place();
    assert!(status.contains(wanted), "{status}");
}
