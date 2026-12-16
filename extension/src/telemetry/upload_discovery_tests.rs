use std::fs;
use std::time::{Duration, Instant};

use super::identity::{self, Slot};
use super::receipt_server::{receipt, ReceiptServer};
use super::uploader::Uploader;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-discovery-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() }
}

#[test]
fn discovery_uploads_a_second_run_and_leaves_an_earlier_launch() {
    let root = temp("walk-up");
    let place = slot();
    let slot_dir = identity::slot_dir(&root, &place);
    let current_a = slot_dir.join("launch-a").join("run1").join("7").join("000001.seg.gz");
    let current_b = slot_dir.join("launch-a").join("run2").join("8").join("000002.seg.gz");
    fs::create_dir_all(current_a.parent().unwrap()).unwrap();
    fs::write(&current_a, b"current-a").unwrap();
    fs::create_dir_all(current_b.parent().unwrap()).unwrap();
    fs::write(&current_b, b"current-b").unwrap();
    std::thread::sleep(Duration::from_millis(50));
    let older = slot_dir.join("launch-old").join("run9").join("3").join("000004.seg.gz");
    fs::create_dir_all(older.parent().unwrap()).unwrap();
    fs::write(&older, b"old-launch").unwrap();
    let server = ReceiptServer::committed();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place);
    uploader.configure("server", &server.base());
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), std::time::Duration::from_secs(10), |_| {
        (current_a.exists() || current_b.exists()).then(|| format!("current segments {} and {} were not both delivered", current_a.display(), current_b.display()))
    });
    assert_eq!(server.count(), 2);
    assert!(!current_a.exists(), "current producer was not uploaded");
    assert!(!current_b.exists(), "second run under the current launch was not uploaded");
    assert_eq!(fs::read(&older).unwrap(), b"old-launch");
}

#[test]
fn a_conflict_does_not_block_the_next_file() {
    let root = temp("two");
    let dir = identity::producer_dir(&root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    let first = dir.join("000001.seg.gz");
    let second = dir.join("000002.seg.gz");
    fs::write(&first, b"conflict").unwrap();
    fs::write(&second, b"later").unwrap();
    let server = ReceiptServer::start(|_, hit| if hit.url.ends_with("/1") { (409, r#"{"error":"different hash"}"#.to_string()) } else { (200, receipt(&hit.url, &hit.sha)) });
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot());
    uploader.configure("server", &server.base());
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), std::time::Duration::from_secs(10), |uploader| {
        (second.exists() || uploader.acknowledged() != 1).then(|| format!("segment {} was not delivered after conflict", second.display()))
    });
    let urls: Vec<String> = server.hits().into_iter().map(|hit| hit.url).collect();
    assert_eq!(urls, ["/telemetry/runs/run1/producers/7/segments/1", "/telemetry/runs/run1/producers/7/segments/2"], "409 blocked the next file");
    assert_eq!(fs::read(&first).unwrap(), b"conflict");
    assert!(!second.exists());
    assert_eq!(uploader.acknowledged(), 1);
}
