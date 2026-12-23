use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-partial-{name}"))
}

fn slot(name: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: "launch-a".into() }
}

fn row(id: &str) -> String {
    format!(r#"[0,"{id}",1,2,3,0,0,0,0,0,0,"amov","STAND","",1]"#)
}

#[test]
fn a_partial_write_keeps_the_complete_row_and_charges_the_torn_tail() {
    let root = temp("partial");
    let place = slot("hc-partial");
    let limits = Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::from_secs(3600), block_age: Duration::ZERO, sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP };
    let mut session = Session::open(&root, &place, "run1", "1", "server", limits).unwrap();
    session.push("[2026,12,11,3600,4]", &format!("[{}]", row("row-prior"))).unwrap();
    session.poll(Instant::now()).unwrap();
    let dir = identity::producer_dir(&root, &place, "run1", "1");
    let open_path = dir.join("000001.open");
    fs::write(dir.join("body-fault"), b"after-row").unwrap();
    super::spool::fail_next_body_write();
    session.push("[2026,12,11,3600,4]", &format!("[{},{}]", row("row-kept"), row("row-lost"))).unwrap();
    let error = session.poll(Instant::now()).unwrap_err();
    assert!(!disk::is_inventory(&error), "{error}");
    session.refuse_unwritten();
    assert_eq!(session.dropped(), 1, "charged {}, want only the torn tail", session.dropped());
    drop(session);
    let sealed = disk::salvage_open(&open_path, &super::segno::Numbering::beside(&open_path)).unwrap().unwrap();
    let text = String::from_utf8(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap()).unwrap();
    assert!(text.contains("row-prior"), "{text}");
    assert!(text.contains("row-kept"), "complete row was truncated: {text}");
    assert!(!text.contains("row-lost"), "{text}");
}

#[test]
fn rows_left_by_a_partial_write_keep_their_timestamp_in_the_next_segment() {
    let root = temp("rotate");
    let place = slot("hc-rotate");
    let limits = Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::ZERO, block_age: Duration::from_secs(3600), sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP };
    let mut session = Session::open(&root, &place, "run1", "1", "server", limits).unwrap();
    let dir = identity::producer_dir(&root, &place, "run1", "1");
    session.push("[2026,12,11,3600,4]", &format!("[{},{}]", row("row-kept"), row("row-tail"))).unwrap();
    fs::write(dir.join("body-fault"), b"after-row").unwrap();
    super::spool::fail_next_body_write();
    let cut = session.cut();
    session.poll(Instant::now()).unwrap();
    let done = session.seal().unwrap();
    let mut segments: Vec<PathBuf> = fs::read_dir(&dir).unwrap().map(|entry| entry.unwrap().path()).filter(|path| path.to_string_lossy().ends_with(".seg.gz")).collect();
    segments.sort();
    let texts: Vec<String> = segments.iter().map(|path| String::from_utf8(disk::gunzip(&fs::read(path).unwrap()).unwrap()).unwrap()).collect();
    assert!(cut.is_err(), "the injected write fault did not fire");
    assert_eq!(done.dropped, 0, "{texts:?}");
    assert_eq!(texts.concat().lines().filter(|line| line.starts_with("R\t")).count(), 2, "{texts:?}");
    assert_eq!(texts.len(), 2, "{texts:?}");
    for text in &texts {
        let mut stamped = false;
        for line in text.lines() {
            match line.as_bytes().first() {
                Some(b'H') => stamped = false,
                Some(b'S') => stamped = line.starts_with("S\t2026\t12\t11\t3600\t4"),
                Some(b'R') => assert!(stamped, "row without its timestamp in segment: {text}"),
                _ => {}
            }
        }
    }
    assert!(texts[0].contains("row-kept") && texts[1].contains("row-tail"), "{texts:?}");
}

#[test]
fn a_failed_seal_open_is_resealed_when_the_session_finishes() {
    let root = temp("seal-fail");
    let place = slot("hc-seal-fail");
    let limits = Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::from_secs(3600), block_age: Duration::ZERO, sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP };
    let mut session = Session::open(&root, &place, "run1", "1", "server", limits).unwrap();
    let dir = identity::producer_dir(&root, &place, "run1", "1");
    session.push("[2026,12,11,3600,4]", &format!("[{}]", row("row-1"))).unwrap();
    session.poll(Instant::now()).unwrap();
    let fault = dir.join("publish-fault");
    fs::write(&fault, b"").unwrap();
    assert!(session.cut().is_err());
    assert!(dir.join("000001.open").exists());
    fs::remove_file(&fault).unwrap();
    session.poll(Instant::now()).expect("poll did not reseal the failed rotate");
    assert!(!dir.join("000001.open").exists(), "failed rotate stayed open for the rest of the session");
    let done = session.seal().unwrap();
    assert!(!dir.join("000001.open").exists());
    assert_eq!((done.last.map(|last| last.seg_no), done.dropped), (Some(1), 0));
    let text = String::from_utf8(disk::gunzip(&fs::read(dir.join("000001.seg.gz")).unwrap()).unwrap()).unwrap();
    assert_eq!(text.matches("row-1").count(), 1, "{text}");
    assert!(!dir.join("000002.seg.gz").exists());
}
