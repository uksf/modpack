use std::fs;
use std::time::{Duration, SystemTime};

use crate::telemetry::identity::{self, Slot};
use crate::telemetry::retain;
use crate::telemetry::spool::{Limits, Session};

fn temp(name: &str) -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-retain-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn slot() -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: "launch-a".to_string() }
}

fn plant(root: &std::path::Path, name: &str, bytes: usize, age: Duration) -> std::path::PathBuf {
    let dir = identity::producer_dir(root, &slot(), "run1", "1");
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join(name);
    fs::write(&path, vec![9_u8; bytes]).unwrap();
    retain::set_age(&path, age).unwrap();
    path
}

#[test]
fn aged_files_move_and_a_young_unsent_file_stays() {
    let root = temp("age");
    let day = Duration::from_secs(24 * 60 * 60);
    let moved = plant(&root, "000001.seg.gz", 40, day * 31);
    let stayed = plant(&root, "000002.seg.gz", 40, day * 29);
    let young = plant(&root, "000003.seg.gz", 40, day);
    let older = plant(&root, "000004.seg.gz", 40, day * 40);
    let slot_dir = identity::slot_dir(&root, &slot());
    retain::pass(&root, &slot_dir, 50, SystemTime::now()).unwrap();
    assert!(!moved.exists());
    assert!(stayed.exists());
    assert_eq!(fs::read(&stayed).unwrap(), vec![9_u8; 40]);
    assert!(young.exists());
    assert_eq!(fs::read(&young).unwrap(), vec![9_u8; 40]);
    assert!(!older.exists());
    let quarantine = root.join("quarantine");
    let names = fs::read_dir(quarantine.join("v3").join("srv").join("dedi").join("launch-a").join("run1").join("1"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect::<Vec<_>>();
    assert_eq!(names, vec!["000001.seg.gz".to_string()]);
    let limits = Limits {
        max_bytes: 4 * 1024 * 1024,
        max_age: Duration::from_secs(3600),
        block_age: Duration::ZERO,
        sync_age: Duration::from_secs(3600),
        disk_cap: 1,
    };
    let mut session = Session::open(&root, &slot(), "run1", "1", "server", limits).unwrap();
    session.push("[1,2,3,4]", r#"[[0,"next",1]]"#).unwrap();
    assert_eq!(session.dropped(), 1);
    assert!(young.exists());
    assert_eq!(fs::read(&young).unwrap(), vec![9_u8; 40]);
}

#[test]
fn quarantine_trim_stays_inside_the_slot_and_keeps_a_token() {
    let root = temp("slot-cap");
    let day = Duration::from_secs(24 * 60 * 60);
    let kept = plant(&root, "000001.seg.gz", 40, day * 31);
    let slot_dir = identity::slot_dir(&root, &slot());
    let other = Slot { server: "srv".to_string(), slot: "hc-0".to_string(), launch: "launch-a".to_string() };
    let other_dir = identity::producer_dir(&root, &other, "run1", "1");
    fs::create_dir_all(&other_dir).unwrap();
    let other_file = other_dir.join("000001.seg.gz");
    fs::write(&other_file, vec![8_u8; 80]).unwrap();
    retain::set_age(&other_file, day * 40).unwrap();
    retain::pass(&root, &identity::slot_dir(&root, &other), 10_000, SystemTime::now()).unwrap();
    let other_quarantine = root.join("quarantine").join("v3").join("srv").join("hc-0").join("launch-a").join("run1").join("1").join("000001.seg.gz");
    assert!(other_quarantine.exists());
    let token_dir = kept.parent().unwrap();
    fs::write(token_dir.join("upload.token"), b"secret").unwrap();
    retain::pass(&root, &slot_dir, 10, SystemTime::now()).unwrap();
    assert!(other_quarantine.exists());
    assert_eq!(fs::read(&other_quarantine).unwrap(), vec![8_u8; 80]);
    assert!(token_dir.join("upload.token").exists(), "maintenance deleted a token");
    let pending = identity::producer_dir(&root, &slot(), "run2", "2");
    fs::create_dir_all(&pending).unwrap();
    fs::write(pending.join("000001.seg.gz"), b"wait").unwrap();
    fs::write(pending.join("upload.token"), b"keep").unwrap();
    retain::pass(&root, &slot_dir, 10_000, SystemTime::now()).unwrap();
    assert_eq!(fs::read(pending.join("upload.token")).unwrap(), b"keep");
}
