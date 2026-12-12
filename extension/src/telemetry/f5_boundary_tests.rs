use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::disk;

fn temp(name: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("uksf-f5b-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
}

fn slot(name: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: "launch-a".into() }
}

#[test]
fn a_torn_write_is_cut_back_to_the_complete_line() {
    let root = temp("torn");
    let place = slot("hc-torn");
    let limits = Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::from_secs(3600), block_age: Duration::ZERO, sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP };
    let mut session = Session::open(&root, &place, "run1", "1", "server", limits).unwrap();
    session.push("[1,2,3,4]", &rows("kept")).unwrap();
    session.poll(Instant::now()).unwrap();
    let open_path = identity::producer_dir(&root, &place, "run1", "1").join("000001.open");
    let before = fs::read(&open_path).unwrap();
    assert!(before.ends_with(b"\n"), "first flush was not a complete line");
    super::spool::fail_next_body_write();
    session.push("[1,2,3,4]", &rows("lost")).unwrap();
    let error = session.poll(Instant::now()).unwrap_err();
    assert!(!disk::is_inventory(&error), "{error}");
    assert_eq!(fs::read(&open_path).unwrap(), before);
    session.refuse_unwritten();
    assert_eq!(session.dropped(), 1);
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",15360.123,15860.5,1.25,0.1,0.2,0.3,4.5,0,0,"amov","STAND","",1]]"#)
}
