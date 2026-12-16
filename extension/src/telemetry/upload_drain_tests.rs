use std::fs;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use super::super::delivery::{self, SealId};
use super::super::format;
use super::super::identity::{self, Slot};
use super::super::uploader::Uploader;
use super::drain_fixture::{clock_time, committed, Api, Driver, PreparePause, Threads, PREPARE};
use super::Config;

const RUNTIME: u64 = u64::MAX - 50;
const RECEIPT_WITHIN: Duration = Duration::from_secs(10);

pub(super) fn expect(runtime: u64, run: &str, producer: &str, bytes: &[u8]) -> String {
    let sha = format::hex(&format::sha256(bytes));
    delivery::expect(runtime, SealId { run: run.into(), producer: producer.into(), seg_no: 1, sha: sha.clone() });
    super::super::wake::signal();
    format!("[\"committed\",\"{sha}\",\"{run}\",\"{producer}\",1]")
}

#[test]
fn a_clock_request_held_in_flight_leaves_the_final_segment_its_window() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-clock");
    let clock_api = Api::start(|line| line.starts_with("GET"), clock_time);
    let final_api = Api::start(|_| false, committed);
    let place = Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() };
    let dir = identity::producer_dir(&root, &place, "drain-clock", "4");
    fs::create_dir_all(&dir).unwrap();
    delivery::bind_runtime(RUNTIME, "drain-clock", "4");
    let config = Config { root: root.to_path_buf(), base_url: final_api.base.clone(), role: "server".into(), server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() };
    let mut workers = Threads::new(&[&clock_api, &final_api]);
    let clock_base = clock_api.base.clone();
    let (turn_tx, turns) = mpsc::channel();
    let handles = super::launch_workers(move || {
        let _ = turn_tx.send(delivery::receipt_for(RUNTIME));
        config.clone()
    }, move || clock_base.clone(), workers.running()).unwrap();
    workers.attach(handles);
    assert_eq!(clock_api.reached(Duration::from_secs(5)), Ok("GET /telemetry/time".to_string()), "the clock worker sent no clock request");
    fs::write(dir.join("000001.seg.gz"), b"final").unwrap();
    let expected = expect(RUNTIME, "drain-clock", "4", b"final");
    let deadline = Instant::now() + RECEIPT_WITHIN;
    let mut receipt = String::new();
    while receipt.is_empty() && let Ok(turn) = turns.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        receipt = turn;
    }
    let clock_pending = super::clock_pending(&clock_api.base);
    let clock_answered = clock_api.answered();
    drop(workers);
    assert_eq!(receipt, expected, "the final receipt did not arrive within {RECEIPT_WITHIN:?} while the clock request was held");
    assert!(clock_pending, "the clock client was no longer waiting when the final receipt arrived");
    assert_eq!(clock_answered, 0, "the clock request was answered before the final receipt");
    assert_eq!(final_api.hits(), vec!["PUT /telemetry/runs/drain-clock/producers/4/segments/1".to_string()]);
}

fn register_final(before_dispatch: bool) {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-prepare");
    let client = identity::for_role("client").unwrap();
    let final_api = Api::start(|line| line.contains("/new-run/"), committed);
    let last = identity::producer_dir(&root, &client, "new-run", "2");
    let backlog = identity::producer_dir(&root, &client, "old-run", "1");
    fs::create_dir_all(&last).unwrap();
    fs::create_dir_all(&backlog).unwrap();
    fs::write(last.join("upload.credential"), format!("{}\nnew", final_api.base)).unwrap();
    fs::write(backlog.join("upload.credential"), format!("{}\nold", final_api.base)).unwrap();
    let segment = last.join("000001.seg.gz");
    fs::write(&segment, b"final").unwrap();
    delivery::bind_runtime(RUNTIME, "new-run", "2");
    let (reached_tx, reached) = mpsc::channel();
    let (release, release_rx) = mpsc::channel();
    if before_dispatch {
        *PREPARE.lock().unwrap() = Some(PreparePause { path: segment.clone(), reached: reached_tx, release: release_rx });
    }
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let driver = Driver::start(uploader, &[&final_api]);
    let prepared = !before_dispatch || reached.recv_timeout(RECEIPT_WITHIN).is_ok();
    let mut dispatched = if before_dispatch { None } else { Some(final_api.reached(RECEIPT_WITHIN)) };
    let expected = expect(RUNTIME, "new-run", "2", b"final");
    let _ = release.send(());
    if dispatched.is_none() { dispatched = Some(final_api.reached(RECEIPT_WITHIN)); }
    let processed = driver.barrier();
    let old = backlog.join("000001.seg.gz");
    let backlog_removed = if before_dispatch {
        fs::write(&old, b"backlog").unwrap();
        super::super::wake::signal();
        driver.until(RECEIPT_WITHIN, |_| !old.exists())
    } else { true };
    final_api.open();
    let final_received = driver.receipt(RECEIPT_WITHIN, RUNTIME, &expected);
    drop(driver);
    *PREPARE.lock().unwrap() = None;
    assert!(prepared, "the final payload was not prepared");
    let final_put = "PUT /telemetry/runs/new-run/producers/2/segments/1";
    assert_eq!(dispatched, Some(Ok(final_put.to_string())));
    assert!(processed, "the uploader did not process the registered final seal");
    assert!(backlog_removed, "the backlog did not complete while the final PUT was held");
    assert_eq!(final_received, Ok(()));
    assert_eq!(final_api.hits().iter().filter(|line| line.as_str() == final_put).count(), 1, "the final PUT was duplicated");
    assert!(!segment.exists(), "the receipted final segment was kept");
}

#[test]
fn missing_receipt_reports_failure_and_stops_the_workers() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-no-receipt");
    let uploader = Uploader::new(root.to_path_buf());
    let driver = Driver::start(uploader, &[]);
    let result = driver.receipt(Duration::from_millis(20), RUNTIME, "expected-receipt");
    drop(driver);
    assert_eq!(result, Err("final receipt missing after 20ms: expected-receipt".to_string()));
}

#[test]
fn final_registration_before_dispatch_keeps_the_backlog_slot_free() {
    register_final(true);
}

#[test]
fn a_final_segment_already_in_flight_is_not_sent_twice() {
    register_final(false);
}
