use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-proof-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn slot(name: &str, launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: launch.into() }
}

fn limits(disk_cap: u64) -> Limits {
    Limits {
        max_bytes: 4 * 1024 * 1024,
        max_age: Duration::from_secs(3600),
        block_age: Duration::ZERO,
        sync_age: Duration::from_secs(3600),
        disk_cap,
    }
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",1,2,3,0,0,0,0,0,0,"amov","STAND","",1]]"#)
}

fn open_session(root: &Path, name: &str, launch: &str, disk_cap: u64) -> Session {
    Session::open(root, &slot(name, launch), "run1", "1", "server", limits(disk_cap)).unwrap()
}

fn clear_place() {
    unsafe {
        std::env::remove_var("UKSF_TELEMETRY_DIR");
        std::env::remove_var("UKSF_TELEMETRY_SERVER");
        std::env::remove_var("UKSF_TELEMETRY_SLOT");
        std::env::remove_var("UKSF_TELEMETRY_LAUNCH");
    }
}

#[test]
fn two_rotations_with_an_upload_between_them_get_different_numbers() {
    let root = temp("reuse");
    {
        let mut session = open_session(&root, "dedi", "launch-a", HOST_CAP);
        session.push("[1,2,3,4]", &rows("a")).unwrap();
        session.seal().unwrap();
    }
    let dir = identity::producer_dir(&root, &slot("dedi", "launch-a"), "run1", "1");
    fs::remove_file(dir.join("000001.seg.gz")).unwrap();
    {
        let mut session = open_session(&root, "dedi", "launch-a", HOST_CAP);
        session.push("[1,2,3,4]", &rows("b")).unwrap();
        session.seal().unwrap();
    }
    assert!(!dir.join("000001.seg.gz").exists(), "segment number was reused");
    assert!(dir.join("000002.seg.gz").exists());
}

#[test]
fn recovery_keeps_the_source_age_on_the_sealed_gzip() {
    let dir = temp("prefix").join("seg");
    fs::create_dir_all(&dir).unwrap();
    let open_path = dir.join("000001.open");
    let complete = b"H\trun1\t1\tserver\t1\t10\t0\t0\nR\t0\tkeep\n";
    let mut torn = complete.to_vec();
    torn.extend_from_slice(b"R\t0\tparti");
    fs::write(&open_path, &torn).unwrap();
    let old = SystemTime::now().checked_sub(Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
    File::options().write(true).open(&open_path).unwrap().set_modified(old).unwrap();
    let sealed = disk::salvage_open(&open_path).unwrap().unwrap();
    assert_eq!(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap(), complete);
    let modified = fs::metadata(&sealed).unwrap().modified().unwrap();
    assert!(modified < SystemTime::now() - Duration::from_secs(30 * 24 * 60 * 60), "sealed mtime {modified:?}");
}

#[test]
fn a_failed_publish_barrier_keeps_the_source() {
    let dir = temp("barrier").join("seg");
    fs::create_dir_all(&dir).unwrap();
    let open_path = dir.join("000002.open");
    let dest = dir.join("000002.seg.gz");
    fs::write(&open_path, b"H\tkeep\n").unwrap();
    fs::create_dir(&dest).unwrap();
    fs::write(dest.join("keep"), b"published-gzip").unwrap();
    let result = disk::salvage_open(&open_path);
    assert!(result.is_err(), "barrier failure must keep the source, got {result:?}");
    assert!(open_path.exists(), "source was deleted before the barrier finished");
    assert!(dest.is_dir(), "destination was replaced");
    assert_eq!(fs::read(dest.join("keep")).unwrap(), b"published-gzip");
}

#[test]
fn the_slot_lock_is_held_after_seal() {
    if let Ok(dir) = std::env::var("UKSF_LOCK_AFTER_SEAL") {
        let result = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
        let _ = fs::write(Path::new(&dir).join("result"), &result);
        std::process::exit(0);
    }
    let _runtime = super::runtime_lock();
    let root = temp("held");
    let probe = root.join("probe");
    fs::create_dir_all(&probe).unwrap();
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "hc-7");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let opened = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    assert_eq!(super::telemetry_seal(), "ok");
    let mut status = String::new();
    for _ in 0..80 {
        status = super::telemetry_status();
        if status.contains("sealed") || status.contains("error") {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    assert!(status.contains("sealed"), "{status}");
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .arg("the_slot_lock_is_held_after_seal")
        .env("UKSF_LOCK_AFTER_SEAL", &probe)
        .env("UKSF_TELEMETRY_DIR", &root)
        .env("UKSF_TELEMETRY_SERVER", "srv")
        .env("UKSF_TELEMETRY_SLOT", "hc-7")
        .env("UKSF_TELEMETRY_LAUNCH", "launch-a")
        .output()
        .unwrap();
    let body = fs::read_to_string(probe.join("result")).unwrap_or_default();
    assert!(body.starts_with("error:"), "loser opened the slot after seal: {body:?} status {:?} stderr {}", output.status.code(), String::from_utf8_lossy(&output.stderr));
    clear_place();
}

#[test]
fn a_losing_open_does_not_quarantine_the_slot() {
    if let Ok(dir) = std::env::var("UKSF_LOSING_RETAIN") {
        let result = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
        std::thread::sleep(Duration::from_secs(20));
        let _ = fs::write(Path::new(&dir).join("result"), &result);
        std::process::exit(0);
    }
    let root = temp("lose-retain");
    let probe = root.join("probe");
    fs::create_dir_all(&probe).unwrap();
    let held = open_session(&root, "hc-8", "launch-a", HOST_CAP);
    let aged = identity::producer_dir(&root, &slot("hc-8", "launch-a"), "run9", "3").join("000001.seg.gz");
    fs::create_dir_all(aged.parent().unwrap()).unwrap();
    fs::write(&aged, b"old-segment").unwrap();
    super::retain::set_age(&aged, Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "hc-8");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .arg("a_losing_open_does_not_quarantine_the_slot")
        .env("UKSF_LOSING_RETAIN", &probe)
        .env("UKSF_TELEMETRY_DIR", &root)
        .env("UKSF_TELEMETRY_SERVER", "srv")
        .env("UKSF_TELEMETRY_SLOT", "hc-8")
        .env("UKSF_TELEMETRY_LAUNCH", "launch-a")
        .output()
        .unwrap();
    let body = fs::read_to_string(probe.join("result")).unwrap_or_default();
    assert!(body.starts_with("error:"), "loser opened the slot: {body:?} status {:?} stderr {}", output.status.code(), String::from_utf8_lossy(&output.stderr));
    assert!(aged.exists(), "losing process quarantined {}", aged.display());
    drop(held);
    clear_place();
}

#[test]
fn the_cap_includes_the_header_of_a_new_segment() {
    let root = temp("header-cap");
    let dir = identity::producer_dir(&root, &slot("dedi", "launch-a"), "run1", "1");
    fs::create_dir_all(&dir).unwrap();
    let stamp = "[1,2,3,4]";
    let body = rows("next");
    let (decoded, _) = super::frames::groups(stamp, &body);
    let encoded = super::format::encode_batch(&decoded[0].stamp, &decoded[0].rows);
    fs::write(dir.join("000009.seg.gz"), vec![3_u8; 80]).unwrap();
    let mut session = open_session(&root, "dedi", "launch-a", 80 + encoded.len() as u64);
    session.push(stamp, &body).unwrap();
    assert_eq!(session.dropped(), 1);
    assert!(!dir.join("000001.open").exists());
    assert!(!dir.join("000010.open").exists());
}

#[test]
fn a_removed_file_during_a_size_walk_counts_as_removed() {
    let dir = temp("walk");
    for index in 0..300 {
        fs::write(dir.join(format!("f{index:04}")), vec![1_u8; 64]).unwrap();
    }
    let walking = dir.clone();
    let handle = std::thread::spawn(move || {
        let mut results = Vec::new();
        for _ in 0..30 {
            results.push(disk::tree_bytes(&walking));
        }
        results
    });
    for index in 0..300 {
        let _ = fs::remove_file(dir.join(format!("f{index:04}")));
    }
    for result in handle.join().unwrap() {
        assert!(result.is_ok(), "{result:?}");
    }
}

#[cfg(windows)]
#[test]
fn an_inventory_error_does_not_drop_the_batch() {
    let root = temp("inventory");
    let mut session = open_session(&root, "hc-6", "launch-a", HOST_CAP);
    let blocked = identity::slot_dir(&root, &slot("hc-6", "launch-a")).join("blocked");
    fs::create_dir_all(&blocked).unwrap();
    fs::write(blocked.join("f"), b"x").unwrap();
    let user = std::env::var("USERNAME").unwrap();
    let denied = std::process::Command::new("icacls").arg(&blocked).arg("/deny").arg(format!("{user}:(OI)(CI)(R)")).status().unwrap();
    assert!(denied.success(), "icacls deny failed");
    let error = session.push("[1,2,3,4]", &rows("kept"));
    let _ = std::process::Command::new("icacls").arg(&blocked).arg("/remove:d").arg(&user).status();
    assert!(error.is_err(), "expected an inventory error");
    assert_eq!(session.dropped(), 0);
    session.poll(std::time::Instant::now()).unwrap();
    let done = session.seal().unwrap();
    assert_eq!(done.rows, 1);
    assert_eq!(done.dropped, 0);
}
