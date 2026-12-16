use std::fs;
use std::time::Duration;

use super::super::delivery;
use super::super::identity;
use super::super::receipt_server::receipt;
use super::super::uploader::Uploader;
use super::drain_fixture::{committed, mismatched_first, Api, Driver, Reply};
use super::upload_drain_tests::expect;

const RUNTIME: u64 = u64::MAX - 51;
const RECEIPT_WITHIN: Duration = Duration::from_secs(10);
const BACKLOG: &str = "PUT /telemetry/runs/old-run/producers/1/segments/1";

#[derive(Clone, Copy, PartialEq)]
enum Fault {
    Reply,
    Unreadable,
    LateCredential,
}

fn retryable_first(url: &str, index: usize, sha: &str) -> (u16, String) {
    if index == 0 { (503, String::new()) } else { committed(url, index, sha) }
}

fn conflict_first(url: &str, index: usize, sha: &str) -> (u16, String) {
    if index == 0 { (409, String::new()) } else { (200, receipt(url, sha)) }
}

fn final_receipt_arrives_while_a_backlog_put_is_held(run: &str, fault: Fault, reply: Reply) {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new(&format!("uksf-drain-{run}"));
    let client = identity::for_role("client").unwrap();
    let (backlog_api, final_api) = (Api::start(|line| line.starts_with("PUT"), mismatched_first), Api::start(|_| false, reply));
    let backlog = identity::producer_dir(&root, &client, "old-run", "1");
    fs::create_dir_all(&backlog).unwrap();
    fs::write(backlog.join("upload.credential"), format!("{}\nold", backlog_api.base)).unwrap();
    fs::write(backlog.join("000001.seg.gz"), b"backlog").unwrap();
    let last = identity::producer_dir(&root, &client, run, "2");
    fs::create_dir_all(&last).unwrap();
    if fault != Fault::LateCredential {
        fs::write(last.join("upload.credential"), format!("{}\nnew", final_api.base)).unwrap();
    }
    delivery::bind_runtime(RUNTIME, run, "2");
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let driver = Driver::start(uploader, &[&backlog_api, &final_api]);
    assert_eq!(backlog_api.reached(Duration::from_secs(5)), Ok(BACKLOG.to_string()));
    let segment = last.join("000001.seg.gz");
    if fault == Fault::Unreadable {
        fs::create_dir_all(&segment).unwrap();
    } else {
        fs::write(&segment, b"final").unwrap();
    }
    let expected = expect(RUNTIME, run, "2", b"final");
    match fault {
        Fault::Unreadable => {
            assert!(driver.until(RECEIPT_WITHIN, |error| error.starts_with("read failed")), "the unreadable final segment was never tried");
            fs::remove_dir(&segment).unwrap();
            fs::write(&segment, b"final").unwrap();
        }
        Fault::LateCredential => {
            assert!(driver.until(RECEIPT_WITHIN, |error| error == "missing producer token"), "the final segment never waited for its credential");
            super::super::credential::publish(&last, &final_api.base, "new").unwrap();
        }
        Fault::Reply => {}
    }
    let receipted = driver.until(RECEIPT_WITHIN, |_| delivery::receipt_for(RUNTIME) == expected);
    let backlog_while_final_outstanding = backlog_api.hits();
    backlog_api.open();
    let backlog_removed = driver.until(RECEIPT_WITHIN, |_| !backlog.join("000001.seg.gz").exists());
    drop(driver);
    assert!(receipted, "the final receipt did not arrive within {RECEIPT_WITHIN:?} while a backlog PUT was held");
    assert_eq!(backlog_while_final_outstanding, vec![BACKLOG.to_string()], "a backlog PUT was sent while the final receipt was outstanding");
    assert!(backlog_removed, "the interrupted backlog segment was never removed");
    assert_eq!(backlog_api.hits(), vec![BACKLOG.to_string(), BACKLOG.to_string()], "the backlog segment was removed without its own matching receipt");
}

#[test]
fn a_retryable_final_failure_keeps_the_backlog_waiting() {
    final_receipt_arrives_while_a_backlog_put_is_held("drain-retry", Fault::Reply, retryable_first);
}

#[test]
fn a_final_conflict_keeps_the_backlog_waiting() {
    final_receipt_arrives_while_a_backlog_put_is_held("drain-conflict", Fault::Reply, conflict_first);
}

#[test]
fn a_final_receipt_mismatch_keeps_the_backlog_waiting() {
    final_receipt_arrives_while_a_backlog_put_is_held("drain-mismatch", Fault::Reply, mismatched_first);
}

#[test]
fn an_unreadable_final_segment_keeps_the_backlog_waiting() {
    final_receipt_arrives_while_a_backlog_put_is_held("drain-unreadable", Fault::Unreadable, committed);
}

#[test]
fn a_late_final_credential_keeps_the_backlog_waiting() {
    final_receipt_arrives_while_a_backlog_put_is_held("drain-credential", Fault::LateCredential, committed);
}
