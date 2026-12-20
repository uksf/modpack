use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::super::identity::Slot;
use super::super::upload_pace::{self, Pace};
use super::super::receipt_server::{receipt, ReceiptServer};
use super::super::uploader::Uploader;
use super::super::wake;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-wake-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: "launch-a".to_string() }
}

fn producer(root: &Path) -> PathBuf {
    let dir = super::super::identity::producer_dir(root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn uploader(root: &Path, port: u16) -> Uploader {
    let mut uploader = Uploader::new(root.to_path_buf()).on_scan_clock();
    uploader.place(root, &slot());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"));
    uploader
}

fn failing_once() -> ReceiptServer {
    ReceiptServer::start(|index, hit| if index == 0 { (500, String::new()) } else { (200, receipt(&hit.url, &hit.sha)) })
}

#[test]
fn seal_wakes_the_uploader_without_waiting_for_the_fallback() {
    let root = temp("seal");
    let dir = producer(&root);
    let open_path = dir.join("000001.open");
    fs::write(&open_path, b"H\trun1\t7\tserver\t1\t1\t0\t0\nR\t0\trow\n").unwrap();
    let seen = wake::generation();
    let waiter = std::thread::spawn(move || {
        let started = Instant::now();
        let woke = wake::wait(seen, Duration::from_secs(1));
        (woke, started.elapsed())
    });
    let before = seen;
    let sealed = super::super::disk::seal_open(&open_path, &super::super::segno::Numbering::beside(&open_path)).expect("seal of 000001.open failed");
    let after = wake::generation();
    let (woke, elapsed) = waiter.join().expect("uploader wait thread failed");
    assert!(after > before, "seal of {} did not signal (generation {before} -> {after})", sealed.path.display());
    assert!(woke, "seal of {} did not wake the uploader within 1s; fallback is 5s", sealed.path.display());
    assert!(elapsed < Duration::from_secs(1), "seal of {} waited {elapsed:?}; fallback is 5s", sealed.path.display());

    let server = ReceiptServer::committed();
    let mut uploader = uploader(&root, server.port);
    let now = Instant::now();
    let mut pace = Pace::new(now);
    pace.after_scan(now, false, before, None, None);
    let idle = upload_pace::service(&mut uploader, &mut pace, now + Duration::from_millis(50), before);
    assert!(idle.is_none(), "scanned {} before the seal wake", sealed.path.display());
    let woken = upload_pace::service(&mut uploader, &mut pace, now + Duration::from_millis(50), after);
    assert!(woken.is_some(), "seal wake did not scan {}", sealed.path.display());
    super::drain_fixture::until_settled(&mut uploader, now + Duration::from_millis(50), Duration::from_secs(10), |uploader| {
        (uploader.acknowledged() != 1).then(|| format!("seal wake of {} was not acknowledged", sealed.path.display()))
    });
    assert_eq!(server.hits().iter().map(|hit| hit.url.as_str()).collect::<Vec<_>>(), ["/telemetry/runs/run1/producers/7/segments/1"]);
    assert!(!sealed.path.exists(), "seal wake did not upload {}", sealed.path.display());
    assert_eq!(uploader.acknowledged(), 1, "seal wake of {} was not a delivery", sealed.path.display());
}

#[test]
fn no_scan_within_one_fallback_without_a_new_segment() {
    let root = temp("quiet");
    let dir = producer(&root);
    let mut uploader = uploader(&root, 9);
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "missing startup scan of {}", dir.display());
    let scans = pace.scans();
    let early = now + upload_pace::FALLBACK - Duration::from_millis(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, early, generation).is_none(), "scanned {} at +{:?} with no new segment", dir.display(), early.duration_since(now));
    assert_eq!(pace.scans(), scans, "scan count for {} changed before the fallback", dir.display());
    assert!(upload_pace::service(&mut uploader, &mut pace, now + upload_pace::FALLBACK, generation).is_some(), "fallback did not scan {}", dir.display());
    assert_eq!(pace.scans(), scans + 1, "fallback scan count for {} was not one", dir.display());
    assert_eq!(uploader.acknowledged(), 0, "empty scan of {} delivered", dir.display());
}

#[test]
fn a_segment_present_at_startup_is_found() {
    let root = temp("startup");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"already-there").unwrap();
    let server = ReceiptServer::committed();
    let mut uploader = uploader(&root, server.port);
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "startup scan skipped {}", path.display());
    super::drain_fixture::until_settled(&mut uploader, now, Duration::from_secs(10), |uploader| {
        (uploader.acknowledged() != 1).then(|| format!("startup segment {} was not acknowledged", path.display()))
    });
    assert_eq!(server.count(), 1);
    assert!(!path.exists(), "startup scan did not upload {}", path.display());
    assert_eq!(uploader.acknowledged(), 1, "startup scan of {} was not a delivery", path.display());
}

#[test]
fn a_backoff_expired_segment_is_retried() {
    let root = temp("backoff");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"retry-me").unwrap();
    let server = failing_once();
    let mut uploader = uploader(&root, server.port);
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "first scan skipped {}", path.display());
    super::drain_fixture::until_settled(&mut uploader, now, Duration::from_secs(10), |uploader| {
        (uploader.last_error() != "http 500").then(|| format!("initial failure for {} did not settle: {}", path.display(), uploader.last_error()))
    });
    assert_eq!(server.count(), 1, "first attempt did not reach {}", path.display());
    assert!(path.exists(), "failed upload deleted {}", path.display());
    let continued = now + Duration::from_millis(20);
    assert!(upload_pace::service(&mut uploader, &mut pace, continued, generation).is_some(), "progress continuation skipped {}", path.display());
    assert_eq!(server.count(), 1, "retried {} before the 2s backoff", path.display());
    let before = now + Duration::from_secs(2) - Duration::from_millis(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, before, generation).is_none(), "scanned {} before backoff expired", path.display());
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(2), generation).is_some(), "backoff expiry did not scan {}", path.display());
    super::drain_fixture::until_settled(&mut uploader, now + Duration::from_secs(2), Duration::from_secs(10), |uploader| {
        (uploader.acknowledged() != 1).then(|| format!("backoff retry of {} was not acknowledged", path.display()))
    });
    assert_eq!(server.count(), 2, "backoff expiry did not retry {}", path.display());
    assert!(!path.exists(), "backoff retry did not upload {}", path.display());
    assert_eq!(uploader.acknowledged(), 1, "backoff retry of {} was not a delivery", path.display());
}
