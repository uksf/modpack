use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::disk;
use super::identity::{self, Slot};
use super::runtime_test::{clear_place, field, place};
use crate::raw::Raw;
use crate::test_log;

const WITHIN: Duration = Duration::from_secs(5);

fn send(id: &str) {
    super::telemetry(Raw("[2026,12,11,86399,800]".into()), Raw(format!(r#"[[0,"{id}",1]]"#)));
}

fn wait_for(what: &str, mut done: impl FnMut() -> bool) {
    let deadline = Instant::now() + WITHIN;
    while !done() {
        assert!(Instant::now() < deadline, "{what} did not happen within {WITHIN:?}: status {}", super::telemetry_status());
        std::thread::sleep(Duration::from_millis(10));
    }
}

fn state() -> String {
    field(&super::telemetry_status(), 0)
}

fn dropped() -> u64 {
    field(&super::telemetry_status(), 5).parse().unwrap()
}

fn sealed_text(dir: &Path) -> String {
    let mut paths: Vec<PathBuf> = fs::read_dir(dir).unwrap().map(|entry| entry.unwrap().path()).filter(|path| path.to_string_lossy().ends_with(".seg.gz")).collect();
    paths.sort();
    paths.iter().map(|path| String::from_utf8(disk::gunzip(&fs::read(path).unwrap()).unwrap()).unwrap()).collect()
}

fn seal(run: &str) {
    assert_eq!(super::telemetry_seal(), "ok", "{run} was not open at seal: {}", super::telemetry_status());
    wait_for(&format!("the seal of {run}"), || matches!(state().as_str(), "sealed" | "error"));
}

struct Fault {
    name: &'static str,
    file: &'static str,
    body: &'static str,
    reason: &'static str,
    rotate: bool,
    first_segment: bool,
}

const STEP: Fault = Fault { name: "", file: "step-fault", body: "", reason: "", rotate: false, first_segment: false };

fn open(run: &str) -> (crate::test_dir::TestDir, PathBuf) {
    let root = crate::test_dir::TestDir::new(&format!("uksf-writer-{run}"));
    place(&root, "hc-81");
    let opened = super::open_ready(run, "server");
    clear_place();
    assert_eq!(opened, "ok", "{run}: {opened}");
    let slot = Slot { server: "srv".into(), slot: "hc-81".into(), launch: "launch-a".into() };
    let dir = identity::producer_dir(&root, &slot, run, "1");
    (root, dir)
}

fn capture_continues_after(fault: &Fault) {
    let _runtime = super::runtime_lock();
    let run = format!("fault-{}", fault.name);
    let (_root, dir) = open(&run);
    let mut sent = vec!["row-during", "row-after"];
    if !fault.first_segment {
        send("row-before");
        sent.insert(0, "row-before");
        wait_for("the first row write", || fs::read_to_string(dir.join("000001.open")).is_ok_and(|text| text.contains("row-before")));
    }
    let planted = dir.join(fault.file);
    fs::write(&planted, fault.body).unwrap();
    send("row-during");
    if fault.rotate {
        assert_eq!(super::telemetry_rotate(), "ok");
    }
    wait_for(&format!("the {} fault", fault.name), || !test_log::lines(&["ERROR", &run, fault.reason]).is_empty());
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(state(), "open", "the {} fault stopped capture", fault.name);
    assert_eq!(test_log::lines(&["ERROR", &run, fault.reason]).len(), 1, "the {} fault was not logged once", fault.name);
    let _ = fs::remove_file(&planted);
    send("row-after");
    wait_for("the recovery line", || !test_log::lines(&["INFO", &run, "writes work again"]).is_empty());
    seal(&run);
    assert_eq!(state(), "sealed", "{} did not end sealed", fault.name);
    assert_eq!(dropped(), 0, "{} dropped rows", fault.name);
    let text = sealed_text(&dir);
    for id in sent {
        assert_eq!(text.matches(id).count(), 1, "{id} was not stored once after the {} fault: {text}", fault.name);
    }
    assert_eq!(test_log::lines(&["INFO", &run, "writes work again"]).len(), 1, "{} recovery was not logged once", fault.name);
}

#[test]
fn capture_continues_after_a_segment_create_fault() {
    capture_continues_after(&Fault { name: "create", body: "create", reason: "injected create fault", first_segment: true, ..STEP });
}

#[test]
fn capture_continues_after_a_header_write_fault() {
    capture_continues_after(&Fault { name: "header", body: "header", reason: "injected header fault", first_segment: true, ..STEP });
}

#[test]
fn capture_continues_after_a_torn_write() {
    capture_continues_after(&Fault { name: "torn", file: "body-fault", body: "torn", reason: ": write", ..STEP });
}

#[test]
fn capture_continues_after_a_partial_write_that_kept_a_row() {
    capture_continues_after(&Fault { name: "partial", file: "body-fault", body: "after-row", reason: ": write", ..STEP });
}

#[test]
fn capture_continues_after_a_sync_fault() {
    capture_continues_after(&Fault { name: "sync", body: "sync", reason: "injected sync fault", ..STEP });
}

#[test]
fn capture_continues_after_a_metadata_fault() {
    capture_continues_after(&Fault { name: "metadata", body: "metadata", reason: "injected metadata fault", ..STEP });
}

#[test]
fn capture_continues_after_a_sync_fault_at_rotation() {
    capture_continues_after(&Fault { name: "rotate-sync", body: "rotate-sync", reason: "injected rotate-sync fault", rotate: true, ..STEP });
}

#[test]
fn capture_continues_after_a_publish_fault_at_rotation() {
    capture_continues_after(&Fault { name: "publish", file: "publish-fault", reason: "publish barrier", rotate: true, ..STEP });
}

#[test]
fn a_create_fault_leaves_no_gap_in_the_segment_numbers() {
    let _runtime = super::runtime_lock();
    let run = "fault-numbers";
    let (_root, dir) = open(run);
    fs::write(dir.join("step-fault"), "header").unwrap();
    send("row-one");
    wait_for("the header fault", || !test_log::lines(&["ERROR", run, "injected header fault"]).is_empty());
    std::thread::sleep(Duration::from_millis(300));
    fs::remove_file(dir.join("step-fault")).unwrap();
    if state() == "open" {
        wait_for("the recovery line", || !test_log::lines(&["INFO", run, "writes work again"]).is_empty());
        seal(run);
    }
    let names: Vec<_> = fs::read_dir(&dir).unwrap().map(|entry| entry.unwrap().file_name()).collect();
    assert!(dir.join("000001.seg.gz").exists(), "{run} skipped segment 1: {names:?}");
}

#[test]
fn a_segment_file_that_vanished_before_its_seal_counts_its_rows_and_frees_capture() {
    let _runtime = super::runtime_lock();
    let run = "fault-vanished";
    let (_root, dir) = open(run);
    let segment = dir.join("000001.open");
    send("row-lost");
    wait_for("the first row write", || fs::read_to_string(&segment).is_ok_and(|text| text.contains("row-lost")));
    fs::write(dir.join("publish-fault"), "").unwrap();
    assert_eq!(super::telemetry_rotate(), "ok");
    wait_for("the publish fault", || !test_log::lines(&["ERROR", run, "publish barrier"]).is_empty());
    wait_for("the segment deletion", || fs::remove_file(&segment).is_ok());
    fs::remove_file(dir.join("publish-fault")).unwrap();
    send("row-next");
    wait_for("the recovery line", || !test_log::lines(&["INFO", run, "writes work again"]).is_empty());
    seal(run);
    assert_eq!(state(), "sealed", "{run} did not end sealed");
    assert_eq!(dropped(), 1, "{run} did not count the lost row");
    assert_eq!(field(&super::telemetry_status(), 4), "1", "{run} still reports the lost row as captured");
    assert_eq!(sealed_text(&dir).matches("row-next").count(), 1, "{run} did not store the next row once");
}

#[test]
fn rows_that_overflow_the_channel_during_a_fault_are_counted_and_the_rest_are_stored_once() {
    let _runtime = super::runtime_lock();
    let run = "fault-overflow";
    let (_root, dir) = open(run);
    fs::write(dir.join("step-fault"), "create").unwrap();
    send("row-0-");
    wait_for("the create fault", || !test_log::lines(&["ERROR", run, "injected create fault"]).is_empty());
    for index in 1..600 {
        send(&format!("row-{index}-"));
    }
    std::thread::sleep(Duration::from_millis(300));
    let refused = dropped();
    assert!(refused >= 600 - 2 - super::CHANNEL_CAP as u64, "{run} held more than the channel bound: dropped {refused} of 600");
    fs::remove_file(dir.join("step-fault")).unwrap();
    assert_eq!(state(), "open", "{run} stopped capture");
    wait_for("the recovery line", || !test_log::lines(&["INFO", run, "writes work again"]).is_empty());
    seal(run);
    assert_eq!(state(), "sealed", "{run} did not end sealed");
    let text = sealed_text(&dir);
    let stored = (0..600).filter(|index| text.contains(&format!("row-{index}-"))).count() as u64;
    assert_eq!(text.matches("row-").count() as u64, stored, "{run} stored a row twice");
    assert_eq!(stored + dropped(), 600, "{run} lost rows without counting them: stored {stored}, dropped {}", dropped());
}
