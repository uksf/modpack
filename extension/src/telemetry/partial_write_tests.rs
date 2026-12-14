use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;

fn temp(name: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("uksf-partial-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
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
    session.push("[1,2,3,4]", &format!("[{}]", row("row-prior"))).unwrap();
    session.poll(Instant::now()).unwrap();
    let dir = identity::producer_dir(&root, &place, "run1", "1");
    let open_path = dir.join("000001.open");
    fs::write(dir.join("body-fault"), b"after-row").unwrap();
    super::spool::fail_next_body_write();
    session.push("[1,2,3,4]", &format!("[{},{}]", row("row-kept"), row("row-lost"))).unwrap();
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
