use std::fs;
use std::time::Duration;

use super::super::delivery;
use super::super::identity;
use super::super::receipt_server::receipt;
use super::super::uploader::Uploader;
use super::drain_fixture::{committed, failed_with, mismatched_first, Api, Driver, Reply};
use super::upload_drain_tests::expect;

const RUNTIME: u64 = u64::MAX - 51;
const WITHIN: Duration = Duration::from_secs(10);
const BACKLOG: &str = "PUT /telemetry/runs/old-run/producers/1/segments/1";

fn duplicate(url: &str, _: usize, sha: &str) -> (u16, String) {
    (200, receipt(url, sha).replace("committed", "duplicate"))
}

fn settle_backlog(reply: Reply, attempts: usize) {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-backlog");
    let client = identity::for_role("client").unwrap();
    let (backlog_api, final_api) = (Api::start(|line| line.starts_with("PUT"), reply), Api::start(|_| false, committed));
    let backlog = identity::producer_dir(&root, &client, "old-run", "1");
    let last = identity::producer_dir(&root, &client, "new-run", "2");
    fs::create_dir_all(&backlog).unwrap();
    fs::create_dir_all(&last).unwrap();
    fs::write(backlog.join("upload.credential"), format!("{}\nold", backlog_api.base)).unwrap();
    fs::write(backlog.join("000001.seg.gz"), b"backlog").unwrap();
    fs::write(last.join("upload.credential"), format!("{}\nnew", final_api.base)).unwrap();
    delivery::bind_runtime(RUNTIME, "new-run", "2");
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let driver = Driver::start(uploader, &[&backlog_api, &final_api]);
    assert_eq!(backlog_api.reached(WITHIN), Ok(BACKLOG.to_string()), "the backlog PUT was not dispatched");
    fs::write(last.join("000001.seg.gz"), b"final").unwrap();
    let expected = expect(RUNTIME, "new-run", "2", b"final");
    let receipted = driver.until(WITHIN, || delivery::receipt_for(RUNTIME) == expected);
    backlog_api.open();
    let mismatch_seen = attempts == 1 || driver.until(WITHIN, || failed_with(backlog.join("000001.seg.gz").display(), "receipt mismatch"));
    let retained = attempts == 1 || backlog.join("000001.seg.gz").exists();
    let removed = driver.until(WITHIN, || !backlog.join("000001.seg.gz").exists());
    drop(driver);
    assert!(receipted, "the final receipt did not arrive while the backlog PUT was held");
    assert!(mismatch_seen && retained, "a mismatched backlog receipt did not retain its segment");
    assert!(removed, "the backlog segment was not removed after a matching receipt");
    assert_eq!(backlog_api.hits(), vec![BACKLOG.to_string(); attempts], "the backlog segment was replayed or removed without its own matching receipt");
}

#[test]
fn a_committed_backlog_receipt_is_settled_without_replay() {
    settle_backlog(committed, 1);
}

#[test]
fn a_duplicate_backlog_receipt_is_settled_without_replay() {
    settle_backlog(duplicate, 1);
}

#[test]
fn a_mismatched_backlog_receipt_keeps_the_file_until_a_matching_receipt() {
    settle_backlog(mismatched_first, 2);
}
