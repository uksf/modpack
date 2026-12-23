use std::fs;
use std::time::Duration;

use super::delivery::{self, SealId};
use super::identity::Slot;
use crate::raw::Raw;
use super::runtime_test::{clear_place, field, final_sha, place_launch, top_level};

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-final-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".into(), slot: "hc-5".into(), launch: "launch-final".into() }
}

fn capture_one_segment(id: &str) -> String {
    let opened = super::open_ready("run1", "server");
    assert_eq!(opened, "ok");
    super::telemetry(Raw("[2026,12,11,3600,4]".into()), Raw(format!(r#"[[0,"{id}",1,2,3,0,0,0,0,0,0,"amov","STAND","",1]]"#)));
    assert_eq!(super::telemetry_seal(), "ok");
    for _ in 0..200 {
        let status = super::telemetry_status();
        if status.starts_with("[\"sealed\"") || status.starts_with("[\"error\"") {
            return status;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    super::telemetry_status()
}

fn sealed_sha(launch_root: &std::path::Path, seg_no: u32) -> String {
    let path = super::identity::producer_dir(launch_root, &slot(), "run1", "1").join(format!("{seg_no:06}.seg.gz"));
    super::format::hex(&super::format::sha256(&fs::read(path).unwrap()))
}

fn runtime_id() -> u64 {
    crate::util::lock(&super::RUNTIME).as_ref().unwrap().id
}

fn assert_only_exact_receipt_settles(status: &str, count: u64, seg_no: u32) {
    let sha = final_sha(status);
    let runtime = runtime_id();
    let id = |seg_no| SealId { run: "run1".into(), producer: "1".into(), seg_no, sha: sha.clone() };
    delivery::bind_runtime(runtime, "run1", "1");
    delivery::expect(runtime, id(seg_no));
    delivery::note(id(count as u32), "count receipt");
    assert_eq!(super::telemetry_flush(), "", "a receipt for the segment count settled the producer");
    delivery::note(id(seg_no), "exact receipt");
    assert_eq!(super::telemetry_flush(), "exact receipt");
}

#[test]
fn a_resumed_writer_reports_its_own_final_segment() {
    let _runtime = super::runtime_lock();
    let root = temp("resume");
    place_launch(&root, "hc-5", "launch-final");
    capture_one_segment("first");
    let status = capture_one_segment("second");
    clear_place();
    assert_eq!(field(&status, 1), format!("[\"run1\",\"1\",2,\"{}\"]", sealed_sha(&root, 2)));
    assert_only_exact_receipt_settles(&status, 1, 2);
}

#[test]
fn an_allocation_gap_before_the_first_seal_keeps_the_real_number() {
    let _runtime = super::runtime_lock();
    let root = temp("gap");
    let slot_dir = super::identity::slot_dir(&root, &slot());
    fs::create_dir_all(&slot_dir).unwrap();
    fs::write(slot_dir.join("wire.hwm"), "run1\t1\t4\n").unwrap();
    place_launch(&root, "hc-5", "launch-final");
    let status = capture_one_segment("after-gap");
    clear_place();
    assert_eq!(field(&status, 1), format!("[\"run1\",\"1\",5,\"{}\"]", sealed_sha(&root, 5)));
    assert_only_exact_receipt_settles(&status, 1, 5);
}

#[test]
fn an_idle_status_has_no_final_segment() {
    let _runtime = super::runtime_lock();
    super::runtime_test::uninstall();
    assert_eq!(super::telemetry_status(), r#"["idle",[],"none"]"#);
    let (tx, _waiting) = crossbeam_channel::bounded(1);
    super::runtime_test::install(u64::MAX - 33, super::WriterState::Idle, tx);
    let status = super::telemetry_status();
    super::runtime_test::uninstall();
    assert_eq!(status, r#"["idle",[],"none"]"#);
}

fn committed_once() -> (u16, std::thread::JoinHandle<()>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
        let _ = request.as_reader().read_to_end(&mut Vec::new());
        let sha = request.headers().iter().find(|item| item.field.equiv("X-Uksf-Sha256")).map(|item| item.value.as_str().to_string()).unwrap();
        let parts: Vec<String> = request.url().split('/').filter(|part| !part.is_empty()).map(str::to_string).collect();
        let body = format!(r#"{{"status":"committed","sha256":"{sha}","run":"{}","producer":{},"segNo":{}}}"#, parts[2], parts[4], parts[6]);
        request.respond(tiny_http::Response::from_string(body)).unwrap();
    });
    (port, handle)
}

#[test]
fn status_and_flush_replies_keep_the_positions_the_mission_reads() {
    let _runtime = super::runtime_lock();
    let root = temp("shape");
    place_launch(&root, "hc-5", "launch-final");
    let status = capture_one_segment("shape");
    clear_place();
    let sha = sealed_sha(&root, 1);
    let fields = top_level(&status);
    assert_eq!(fields.len(), 3, "{status}");
    assert_eq!(fields[0], "\"sealed\"");
    assert_eq!(fields[1], format!("[\"run1\",\"1\",1,\"{sha}\"]"), "final moved: {status}");
    assert_eq!(fields[2], "\"none\"", "token moved: {status}");
    let (port, server) = committed_once();
    let mut uploader = super::uploader::Uploader::new(root.clone());
    uploader.place(&root, &slot());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"));
    uploader.tick(std::time::Instant::now());
    server.join().unwrap();
    let expected = format!("[\"committed\",\"{sha}\",\"run1\",\"1\",1]");
    super::upload::drain_fixture::until_settled(&mut uploader, std::time::Instant::now(), std::time::Duration::from_secs(10), |_| {
        (super::telemetry_flush() != expected).then(|| format!("final receipt for {sha} was not observed"))
    });
    assert_eq!(super::telemetry_flush(), expected);
}

#[test]
fn a_replaced_runtime_forgets_its_receipts_and_ignores_other_producers() {
    let _runtime = super::runtime_lock();
    let id = |producer: &str, seg_no| SealId { run: "run1".into(), producer: producer.into(), seg_no, sha: "abc".into() };
    let (old, new) = (u64::MAX - 30, u64::MAX - 31);
    delivery::bind_runtime(old, "run1", "1");
    delivery::expect(old, id("1", 3));
    delivery::note(id("1", 3), "old receipt");
    assert_eq!(delivery::receipt_for(old), "old receipt");
    delivery::bind_runtime(new, "run1", "1");
    delivery::expect(new, id("1", 3));
    assert_eq!(delivery::receipt_for(old), "");
    assert_eq!(delivery::receipt_for(new), "", "a receipt from the replaced runtime settled the new one");
    delivery::note(id("2", 3), "other producer");
    delivery::note(id("1", 4), "later segment");
    delivery::note(id("1", 3), "late lower segment");
    assert_eq!(delivery::receipt_for(new), "");
}

#[test]
fn expecting_a_final_seal_wakes_the_uploader() {
    let _runtime = super::runtime_lock();
    let runtime = u64::MAX - 32;
    let id = SealId { run: "run1".into(), producer: "1".into(), seg_no: 2, sha: "def".into() };
    delivery::bind_runtime(runtime, "run1", "1");
    let seen = super::wake::generation();
    delivery::expect(runtime, id);
    assert!(super::wake::wait(seen, Duration::ZERO), "delivery::expect did not wake the uploader");
}
