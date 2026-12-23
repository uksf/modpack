use std::fs;
use std::io::Write;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use super::disk;
use super::identity::Slot;
use super::lock::SlotLock;
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-lines-{name}"))
}

fn slot(launch: &str) -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: launch.to_string() }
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
    format!(r#"[[0,"{id}",15360.123,15860.5,1.25,0.1,0.2,0.3,4.5,0,0,"amov","STAND","",1]]"#)
}

fn open(root: &std::path::Path, launch: &str, disk_cap: u64) -> Session {
    Session::open(root, &slot(launch), "run1", "1", "server", limits(disk_cap)).unwrap()
}

#[test]
fn a_torn_line_keeps_only_the_preceding_lines() {
    let root = temp("tear");
    let dir = super::identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::create_dir_all(&dir).unwrap();
    let complete = b"H\trun1\t1\tserver\t1\t10\t0\t0\nS\t1\t2\t3\t4\nR\t0\tkeep\n";
    let mut torn = complete.to_vec();
    torn.extend_from_slice(b"R\t0\tparti");
    fs::write(dir.join("000001.open"), &torn).unwrap();
    let _session = open(&root, "launch-a", HOST_CAP);
    let sealed = dir.join("000001.seg.gz");
    assert!(sealed.exists());
    assert!(!dir.join("000001.open").exists());
    assert_eq!(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap(), complete);
}

#[test]
fn a_sealed_gzip_is_the_fsynced_open_bytes() {
    let root = temp("gzip");
    let dir = root.join("seg");
    fs::create_dir_all(&dir).unwrap();
    let open_path = dir.join("000003.open");
    let bytes = b"H\trun1\t1\tserver\t3\t99\t4\t5\nS\t1\t2\t3\t4\nR\t0\trow\n";
    {
        let mut file = fs::File::create(&open_path).unwrap();
        file.write_all(bytes).unwrap();
        file.sync_all().unwrap();
    }
    let sealed = disk::seal_open(&open_path, &super::segno::Numbering::beside(&open_path)).unwrap();
    assert_eq!(sealed.path, dir.join("000003.seg.gz"));
    assert!(!open_path.exists());
    assert_eq!(disk::gunzip(&fs::read(&sealed.path).unwrap()).unwrap(), bytes);
}

#[test]
fn seal_writes_header_and_capture_lines() {
    let root = temp("lines");
    let mut session = open(&root, "launch-a", HOST_CAP);
    session.push("[2026,12,11,3600,4]", &rows("2:9")).unwrap();
    let done = session.seal().unwrap();
    assert_eq!(done.last.map(|last| last.seg_no), Some(1));
    let dir = super::identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    let plain = disk::gunzip(&fs::read(dir.join("000001.seg.gz")).unwrap()).unwrap();
    let text = String::from_utf8(plain).unwrap();
    assert!(text.starts_with("H\trun1\t1\tserver\t1\t"), "{text}");
    assert!(text.contains("\nS\t2026\t12\t11\t3600\t4\nR\t"), "{text}");
    assert_eq!(text.lines().filter(|line| line.starts_with("R\t")).count(), 1, "{text}");
    assert!(text.contains("15360.123"));
    assert!(text.contains("2:9"));
    assert!(!dir.join("manifest.json").exists());
}

#[test]
fn a_tiny_cap_drops_the_next_row_and_keeps_the_file() {
    let root = temp("cap");
    let dir = super::identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::create_dir_all(&dir).unwrap();
    let planted = dir.join("000001.seg.gz");
    fs::write(&planted, vec![7_u8; 64]).unwrap();
    let mut session = open(&root, "launch-a", 64);
    session.push("[2026,12,11,3600,4]", &rows("next")).unwrap();
    assert_eq!(session.dropped(), 1);
    session.poll(Instant::now()).unwrap();
    assert_eq!(session.dropped(), 1);
    assert_eq!(fs::read(&planted).unwrap(), vec![7_u8; 64]);
    assert!(!dir.join("000002.open").exists());
    assert!(!dir.join("000002.seg.gz").exists());
    let shared = Arc::new(super::Shared::new());
    let mut applied = 0_u64;
    super::writer::note_dropped(&shared, session.dropped(), &mut applied);
    assert_eq!(shared.dropped.load(Ordering::Relaxed), 1);
}

#[test]
fn two_launch_ids_do_not_share_a_file() {
    let root = temp("launches");
    {
        let mut first = open(&root, "launch-a", HOST_CAP);
        first.push("[2026,12,11,3600,4]", &rows("a")).unwrap();
        first.seal().unwrap();
    }
    {
        let mut second = open(&root, "launch-b", HOST_CAP);
        second.push("[2026,12,11,3600,4]", &rows("b")).unwrap();
        second.seal().unwrap();
    }
    let a = super::identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    let b = super::identity::producer_dir(&root, &slot("launch-b"), "run1", "1");
    assert!(a.join("000001.seg.gz").exists());
    assert!(!b.join("000001.seg.gz").exists(), "second launch reused API key (run1, 1, 1)");
    assert!(b.join("000002.seg.gz").exists(), "second launch did not get a distinct API key");
}

#[test]
fn a_second_open_cannot_take_the_same_slot() {
    let root = temp("lock");
    let held = open(&root, "launch-a", HOST_CAP);
    let again = Session::open(&root, &slot("launch-b"), "run1", "1", "server", limits(HOST_CAP));
    assert!(again.is_err());
    drop(held);
    assert!(Session::open(&root, &slot("launch-b"), "run1", "1", "server", limits(HOST_CAP)).is_ok());
}

#[test]
fn a_second_process_cannot_open_the_same_slot() {
    if let Ok(dir) = std::env::var("UKSF_SLOT_LOCK_PROBE") {
        let blocked = SlotLock::acquire(std::path::Path::new(&dir)).is_err();
        let _ = fs::write(std::path::Path::new(&dir).join(if blocked { "blocked" } else { "acquired" }), b"1");
        std::process::exit(if blocked { 0 } else { 2 });
    }
    let dir = temp("proc");
    let held = SlotLock::acquire(&dir).unwrap();
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .arg("a_second_process_cannot_open_the_same_slot")
        .env("UKSF_SLOT_LOCK_PROBE", &dir)
        .output()
        .unwrap();
    drop(held);
    assert!(dir.join("blocked").exists(), "status {:?} stderr {}", output.status.code(), String::from_utf8_lossy(&output.stderr));
}
