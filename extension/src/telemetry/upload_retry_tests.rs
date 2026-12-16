use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::super::identity::{self, Slot};
use super::super::upload_pace::{self, Pace};
use super::super::receipt_server::{receipt, ReceiptServer};
use super::super::uploader::Uploader;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-retry-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: "launch-a".to_string() }
}

fn producer(root: &Path) -> PathBuf {
    let dir = identity::producer_dir(root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn rejecting_twice() -> ReceiptServer {
    ReceiptServer::start(|index, hit| if index < 2 { (401, String::new()) } else { (200, receipt(&hit.url, &hit.sha)) })
}

#[test]
fn listing_failure_uploads_at_the_two_second_retry_not_the_fallback() {
    let root = temp("list");
    let blocked = root.join("srv").join("dedi");
    fs::create_dir_all(blocked.parent().unwrap()).unwrap();
    fs::write(&blocked, b"not-a-directory").unwrap();
    let mut uploader = Uploader::new(root.clone()).on_scan_clock();
    uploader.place(&root, &slot());
    uploader.configure("server", "http://127.0.0.1:9");
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "listing failure of {} did not scan", blocked.display());
    fs::remove_file(&blocked).unwrap();
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"after-list-failure").unwrap();
    let server = ReceiptServer::committed();
    uploader.configure("server", &server.base());
    let early = now + Duration::from_secs(2) - Duration::from_millis(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, early, generation).is_none(), "scanned {} before the 2s listing retry", path.display());
    assert!(path.exists(), "uploaded {} before the 2s listing retry", path.display());
    let retried = upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(2), generation);
    assert!(retried.is_some(), "2s listing retry did not scan {}; fallback is 5s and no fresh signal", path.display());
    assert!(!path.exists(), "2s listing retry did not upload {}", path.display());
    assert_eq!(uploader.acknowledged(), 1, "2s listing retry of {} was not a delivery", path.display());
}

#[test]
fn aged_rejection_does_not_hide_the_later_auth_deadline() {
    let _runtime = super::super::runtime_lock();
    let root = temp("auth");
    let client = identity::for_role("client").unwrap();
    let aged = identity::producer_dir(&root, &client, "run-a", "1").join("000001.seg.gz");
    fs::create_dir_all(aged.parent().unwrap()).unwrap();
    fs::write(&aged, b"aged").unwrap();
    fs::write(aged.parent().unwrap().join("upload.token"), b"token-a").unwrap();
    let server = rejecting_twice();
    let mut uploader = Uploader::new(root.clone()).on_scan_clock();
    uploader.place(&root, &client);
    uploader.configure("client", &server.base());
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "first scan skipped {}", aged.display());
    assert_eq!(server.count(), 1, "rejected producer {} did not PUT", aged.display());
    let age = Duration::from_secs(3 * 86400 + 60);
    super::super::retain::set_age(&aged, age).unwrap();
    super::super::retain::set_age(&aged.parent().unwrap().join("upload.token"), age).unwrap();
    let later = identity::producer_dir(&root, &client, "run-b", "2").join("000001.seg.gz");
    fs::create_dir_all(later.parent().unwrap()).unwrap();
    fs::write(&later, b"later").unwrap();
    fs::write(later.parent().unwrap().join("upload.token"), b"token-b").unwrap();
    let removed_at = now + Duration::from_secs(60);
    super::super::retain::sweep(&root);
    assert!(upload_pace::service(&mut uploader, &mut pace, removed_at, generation).is_some(), "retention scan skipped {}", aged.display());
    assert!(!aged.exists(), "retention left rejected producer {}", aged.display());
    assert_eq!(server.count(), 2, "later producer {} did not take its rejecting PUT", later.display());
    let auth_at = removed_at + Duration::from_secs(60);
    let between = auth_at - upload_pace::FALLBACK + Duration::from_secs(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, between, generation).is_some(), "fallback before {} auth deadline did not scan", later.display());
    assert_eq!(server.count(), 2, "fallback scan sent {} before its auth deadline", later.display());
    assert!(later.exists(), "fallback scan deleted {}", later.display());
    let early = auth_at - Duration::from_millis(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, early, generation).is_none(), "scanned {} before its auth deadline", later.display());
    let sent = upload_pace::service(&mut uploader, &mut pace, auth_at, generation);
    assert!(sent.is_some(), "auth deadline did not scan {}; next fallback is later and no fresh signal", later.display());
    assert_eq!(server.count(), 3, "auth deadline did not PUT {}", later.display());
    assert!(!later.exists(), "auth deadline did not upload {}", later.display());
    assert_eq!(uploader.acknowledged(), 1, "auth deadline of {} was not a delivery", later.display());
}

#[test]
fn a_rejection_survives_a_scan_that_misses_its_producer() {
    let _runtime = super::super::runtime_lock();
    let root = temp("hidden");
    let client = identity::for_role("client").unwrap();
    let dir = identity::producer_dir(&root, &client, "run-a", "1");
    let segment = dir.join("000001.seg.gz");
    fs::create_dir_all(&dir).unwrap();
    fs::write(&segment, b"segment").unwrap();
    fs::write(dir.join("upload.token"), b"token-a").unwrap();
    let server = rejecting_twice();
    let mut uploader = Uploader::new(root.clone()).on_scan_clock();
    uploader.place(&root, &client);
    uploader.configure("client", &server.base());
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "first scan skipped {}", segment.display());
    assert_eq!(server.count(), 1, "producer {} did not take its rejecting PUT", segment.display());
    let hidden = dir.with_extension("hidden");
    fs::rename(&dir, &hidden).unwrap();
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(1), generation + 1).is_some(), "wake did not scan while {} was hidden", dir.display());
    fs::rename(&hidden, &dir).unwrap();
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(2), generation + 2).is_some(), "wake did not scan after {} returned", dir.display());
    assert_eq!(server.count(), 1, "producer {} sent a PUT before its auth deadline after a scan missed it", segment.display());
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(60), generation + 2).is_some(), "auth deadline did not scan {}", segment.display());
    assert_eq!(server.count(), 2, "auth deadline did not PUT {}", segment.display());
}

fn advancing_clock(start: Instant) -> (Arc<Mutex<Instant>>, impl Fn() -> Instant + Send + 'static) {
    let clock = Arc::new(Mutex::new(start));
    let read = Arc::clone(&clock);
    (clock, move || *read.lock().unwrap())
}

#[test]
fn a_slow_failure_is_held_two_seconds_from_when_it_arrived() {
    let root = temp("slow");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"slow").unwrap();
    let start = Instant::now();
    let (clock, read) = advancing_clock(start);
    let server = ReceiptServer::start(move |index, hit| {
        if index > 0 {
            return (200, receipt(&hit.url, &hit.sha));
        }
        *clock.lock().unwrap() = start + Duration::from_secs(3);
        (500, String::new())
    });
    let mut uploader = Uploader::new(root.to_path_buf()).with_clock(read);
    uploader.place(&root, &slot());
    uploader.configure("server", &server.base());
    let mut pace = Pace::new(start);
    let generation = pace.seen();
    upload_pace::service(&mut uploader, &mut pace, start, generation).expect("first scan skipped");
    for early in [start + Duration::from_millis(20), start + Duration::from_millis(4999)] {
        upload_pace::service(&mut uploader, &mut pace, early, generation);
        assert_eq!(server.count(), 1, "retried {} at +{:?}, before 2 s after the failure at +3 s", path.display(), early - start);
    }
    assert!(upload_pace::service(&mut uploader, &mut pace, start + Duration::from_secs(5), generation).is_some(), "the hold end did not wake the scheduler");
    assert_eq!(server.count(), 2, "{} was not retried when its hold ended", path.display());
    assert_eq!(uploader.acknowledged(), 1);
}

fn host_rejection_is_held_for_a_minute(role: &str, host_slot: &str, status: u16) {
    let root = temp(&format!("host-auth-{role}"));
    let place = Slot { server: "srv".to_string(), slot: host_slot.to_string(), launch: "launch-a".to_string() };
    let dir = identity::producer_dir(&root, &place, "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("000001.seg.gz"), b"host").unwrap();
    let server = ReceiptServer::start(move |index, hit| if index == 0 { (status, String::new()) } else { (200, receipt(&hit.url, &hit.sha)) });
    let start = Instant::now();
    let mut uploader = Uploader::new(root.to_path_buf()).with_clock(move || start);
    uploader.place(&root, &place);
    uploader.configure(role, &server.base());
    let mut pace = Pace::new(start);
    let generation = pace.seen();
    upload_pace::service(&mut uploader, &mut pace, start, generation).expect("first scan skipped");
    for early in [start + Duration::from_millis(20), start + Duration::from_secs(30), start + Duration::from_millis(59_999)] {
        upload_pace::service(&mut uploader, &mut pace, early, generation);
        assert_eq!(server.count(), 1, "{role} PUT again at +{:?} after http {status}", early - start);
    }
    assert!(upload_pace::service(&mut uploader, &mut pace, start + Duration::from_secs(60), generation).is_some(), "{role} hold end did not wake the scheduler");
    assert_eq!(server.count(), 2, "{role} was not retried when the hold ended");
    assert_eq!(uploader.acknowledged(), 1);
}

#[test]
fn a_server_401_is_held_until_the_rejection_hold_ends() {
    host_rejection_is_held_for_a_minute("server", "dedi", 401);
}

#[test]
fn an_hc_403_is_held_until_the_rejection_hold_ends() {
    host_rejection_is_held_for_a_minute("hc", "hc-41", 403);
}
