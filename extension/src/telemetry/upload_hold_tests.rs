use std::fs;
use std::time::{Duration, Instant};

use super::super::identity::{self, Slot};
use super::super::receipt_server::{receipt, Hit, ReceiptServer};
use super::super::upload_pace::{self, Pace};
use super::super::uploader::{Tick, Uploader};

fn slot() -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: "launch-a".to_string() }
}

fn hidden_path_keeps_its_hold(name: &str, first: fn(&Hit) -> (u16, String), unreadable: bool) {
    let root = crate::test_dir::TestDir::new(&format!("uksf-hold-{name}"));
    let dir = identity::producer_dir(&root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    let segment = dir.join("000001.seg.gz");
    if unreadable {
        fs::create_dir_all(&segment).unwrap();
    } else {
        fs::write(&segment, b"held").unwrap();
    }
    let server = ReceiptServer::start(move |index, hit| if index == 0 { first(hit) } else { (200, receipt(&hit.url, &hit.sha)) });
    let start = Instant::now();
    let mut uploader = Uploader::new(root.to_path_buf()).with_clock(move || start);
    uploader.place(&root, &slot());
    uploader.configure("server", &server.base());
    let mut pace = Pace::new(start);
    let generation = pace.seen();
    upload_pace::service(&mut uploader, &mut pace, start, generation).expect("first scan skipped");
    super::drain_fixture::until_settled(&mut uploader, start, Duration::from_secs(10), |uploader| {
        uploader.last_error().is_empty().then(|| format!("{name}: initial failure of {} did not settle", segment.display()))
    });
    let attempts = server.count();
    let hidden = dir.join("hidden");
    fs::rename(&segment, &hidden).unwrap();
    upload_pace::service(&mut uploader, &mut pace, start + Duration::from_millis(500), generation + 1).expect("wake did not scan while hidden");
    if unreadable {
        fs::remove_dir(&hidden).unwrap();
        fs::write(&segment, b"held").unwrap();
    } else {
        fs::rename(&hidden, &segment).unwrap();
    }
    upload_pace::service(&mut uploader, &mut pace, start + Duration::from_secs(1), generation + 2).expect("wake did not scan after the path returned");
    assert_eq!(server.count(), attempts, "{name}: {} was sent before its hold ended after a scan missed it", segment.display());
    upload_pace::service(&mut uploader, &mut pace, start + Duration::from_secs(2), generation + 2).expect("the hold end did not wake the scheduler");
    super::drain_fixture::until_settled(&mut uploader, start + Duration::from_secs(2), Duration::from_secs(10), |uploader| {
        (uploader.acknowledged() != 1).then(|| format!("{name}: retry of {} was not acknowledged", segment.display()))
    });
    assert_eq!(server.count(), attempts + 1, "{name}: {} was not sent when its hold ended: {}", segment.display(), uploader.last_error());
    assert_eq!(uploader.acknowledged(), 1, "{name}");
}

#[test]
fn a_read_failure_hold_survives_a_missed_scan() {
    hidden_path_keeps_its_hold("read", |hit| (200, receipt(&hit.url, &hit.sha)), true);
}

#[test]
fn a_conflict_hold_survives_a_missed_scan() {
    hidden_path_keeps_its_hold("conflict", |_| (409, String::new()), false);
}

#[test]
fn a_retryable_failure_hold_survives_a_missed_scan() {
    hidden_path_keeps_its_hold("retryable", |_| (503, String::new()), false);
}

#[test]
fn a_receipt_mismatch_hold_survives_a_missed_scan() {
    hidden_path_keeps_its_hold("mismatch", |hit| (200, receipt(&hit.url, &hit.sha).replace("committed", "pending")), false);
}

#[test]
fn a_superseded_file_hold_does_not_wake_the_scheduler() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-hold-overlap");
    let server = ReceiptServer::start(|index, hit| match index {
        0 => (500, String::new()),
        1 => (401, String::new()),
        _ => (200, receipt(&hit.url, &hit.sha)),
    });
    let client = identity::for_role("client").unwrap();
    let dir = identity::producer_dir(&root, &client, "run1", "1");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("upload.credential"), format!("{}\ntoken", server.base())).unwrap();
    fs::write(dir.join("000001.seg.gz"), b"first").unwrap();
    fs::write(dir.join("000002.seg.gz"), b"second").unwrap();
    let start = Instant::now();
    let mut uploader = Uploader::new(root.to_path_buf()).with_clock(move || start);
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let mut pace = Pace::new(start);
    let generation = pace.seen();
    upload_pace::service(&mut uploader, &mut pace, start, generation).expect("first scan skipped");
    upload_pace::service(&mut uploader, &mut pace, start + Duration::from_millis(20), generation).expect("follow-up scan skipped");
    super::drain_fixture::until_settled(&mut uploader, start + Duration::from_millis(20), Duration::from_secs(10), |uploader| {
        uploader.rejection_deadline(&dir).is_none().then(|| format!("rejection of {} did not settle", dir.display()))
    });
    assert_eq!(server.count(), 2);
    let continued = start + Duration::from_millis(40);
    if let Some(tick) = upload_pace::service(&mut uploader, &mut pace, continued, generation) {
        assert!(!matches!(tick, Tick::Progress), "the rejected producer in {} kept progressing", dir.display());
    }
    assert_eq!(server.count(), 2, "the progress continuation sent a held segment from {}", dir.display());
    assert!(upload_pace::service(&mut uploader, &mut pace, start + Duration::from_secs(2), generation).is_none(), "the scheduler woke at a file hold the producer rejection supersedes");
    let deadline = uploader.rejection_deadline(&dir).expect("producer rejection deadline missing");
    assert!(upload_pace::service(&mut uploader, &mut pace, deadline, generation).is_some(), "the producer hold end did not wake the scheduler");
    super::drain_fixture::until_settled(&mut uploader, deadline, Duration::from_secs(10), |uploader| {
        (uploader.acknowledged() != 2).then(|| format!("retry of segments in {} was not acknowledged: {}", dir.display(), uploader.acknowledged()))
    });
    assert_eq!(server.count(), 4, "both segments were not sent when the producer hold ended");
    assert_eq!(uploader.acknowledged(), 2);
}
