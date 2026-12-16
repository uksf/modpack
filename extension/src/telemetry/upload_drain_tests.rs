use std::fs;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use super::super::delivery::{self, SealId};
use super::super::format;
use super::super::identity::{self, Slot};
use super::super::uploader::Uploader;
use super::drain_fixture::{clock_time, committed, Api, Driver, Threads};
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
    let (clock_base, clock_running) = (clock_api.base.clone(), workers.running());
    workers.spawn(move || super::clock_with(move || clock_base.clone(), clock_running));
    let (turn_tx, turns) = mpsc::channel();
    let upload_running = workers.running();
    workers.spawn(move || {
        super::run_with(move || config.clone(), move || {
            let _ = turn_tx.send(delivery::receipt_for(RUNTIME));
            upload_running()
        })
    });
    assert_eq!(clock_api.reached(Duration::from_secs(5)), Ok("GET /telemetry/time".to_string()), "the clock worker sent no clock request");
    fs::write(dir.join("000001.seg.gz"), b"final").unwrap();
    let expected = expect(RUNTIME, "drain-clock", "4", b"final");
    let deadline = Instant::now() + RECEIPT_WITHIN;
    let mut receipt = String::new();
    while receipt.is_empty() && let Ok(turn) = turns.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        receipt = turn;
    }
    let clock_answered = clock_api.answered();
    drop(workers);
    assert_eq!(receipt, expected, "the final receipt did not arrive within {RECEIPT_WITHIN:?} while the clock request was held");
    assert_eq!(clock_answered, 0, "the clock request was answered before the final receipt");
    assert_eq!(final_api.hits(), vec!["PUT /telemetry/runs/drain-clock/producers/4/segments/1".to_string()]);
}

#[test]
fn a_put_already_in_flight_for_the_final_segment_is_not_sent_twice() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-promoted");
    let client = identity::for_role("client").unwrap();
    let final_api = Api::start(|line| line.starts_with("PUT"), committed);
    let dir = identity::producer_dir(&root, &client, "drain-promoted", "2");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("upload.credential"), format!("{}\nnew", final_api.base)).unwrap();
    fs::write(dir.join("000001.seg.gz"), b"final").unwrap();
    delivery::bind_runtime(RUNTIME, "drain-promoted", "2");
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let driver = Driver::start(uploader, &[&final_api]);
    let segment = "PUT /telemetry/runs/drain-promoted/producers/2/segments/1".to_string();
    assert_eq!(final_api.reached(Duration::from_secs(5)), Ok(segment.clone()));
    let expected = expect(RUNTIME, "drain-promoted", "2", b"final");
    let second = final_api.reached(Duration::from_millis(500));
    final_api.open();
    let receipted = driver.until(RECEIPT_WITHIN, |_| delivery::receipt_for(RUNTIME) == expected);
    drop(driver);
    assert!(receipted, "the final receipt did not arrive after the in-flight PUT was answered");
    assert!(second.is_err(), "a second PUT of the final segment was sent while the first was in flight");
    assert_eq!(final_api.hits(), vec![segment]);
    assert!(!dir.join("000001.seg.gz").exists(), "the final segment was kept after its receipt");
}
