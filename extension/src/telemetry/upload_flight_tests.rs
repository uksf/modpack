use std::fs;
use std::path::Path;
use std::sync::mpsc;
use std::time::{Duration, Instant, SystemTime};

use super::super::identity;
use super::super::receipt_server::ReceiptServer;
use super::super::uploader::Uploader;

const SLOW_FAILURE: Duration = Duration::from_secs(25);
const WITHIN: Duration = Duration::from_secs(10);

fn plant(dir: &Path, seg_no: u32, written: SystemTime) {
    let path = dir.join(format!("{seg_no:06}.seg.gz"));
    fs::write(&path, format!("segment {seg_no}")).unwrap();
    fs::File::options().write(true).open(&path).unwrap().set_modified(written).unwrap();
}

fn launched_after(uploader: &mut Uploader, now: Instant, count: usize) -> Vec<String> {
    let deadline = Instant::now() + WITHIN;
    while uploader.launched().len() < count && Instant::now() < deadline {
        uploader.tick(now);
    }
    uploader.launched().to_vec()
}

#[test]
fn slow_failures_from_an_earlier_issuer_do_not_starve_a_healthy_issuer() {
    let _runtime = super::super::runtime_lock();
    super::super::delivery::bind_runtime(u64::MAX - 71, "fair-final", "9");
    let root = crate::test_dir::TestDir::new("uksf-upload-fairness");
    let client = identity::for_role("client").unwrap();
    let (release, released) = mpsc::channel::<()>();
    let slow = ReceiptServer::start(move |_, _| {
        let _ = released.recv_timeout(WITHIN);
        (500, String::new())
    });
    let healthy = ReceiptServer::committed();
    let backlog = identity::producer_dir(&root, &client, "fair-old", "1");
    let current = identity::producer_dir(&root, &client, "fair-new", "2");
    fs::create_dir_all(&backlog).unwrap();
    fs::create_dir_all(&current).unwrap();
    fs::write(backlog.join("upload.credential"), format!("http://127.0.0.1:{}\nold", slow.port)).unwrap();
    fs::write(current.join("upload.credential"), format!("http://127.0.0.1:{}\nnew", healthy.port)).unwrap();
    let written = SystemTime::now() - Duration::from_secs(600);
    for seg_no in 1..=4 {
        plant(&backlog, seg_no, written + Duration::from_secs(u64::from(seg_no)));
    }
    plant(&current, 1, written + Duration::from_secs(10));
    let mut uploader = Uploader::new(root.to_path_buf()).on_scan_clock();
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let mut now = Instant::now();
    let mut launched = launched_after(&mut uploader, now, 1);
    for count in 2..=5 {
        now += SLOW_FAILURE;
        release.send(()).unwrap();
        launched = launched_after(&mut uploader, now, count);
    }
    drop(release);
    assert_eq!(
        launched[..5],
        [
            "/telemetry/runs/fair-old/producers/1/segments/1",
            "/telemetry/runs/fair-old/producers/1/segments/2",
            "/telemetry/runs/fair-old/producers/1/segments/3",
            "/telemetry/runs/fair-old/producers/1/segments/4",
            "/telemetry/runs/fair-new/producers/2/segments/1",
        ]
    );
    let deadline = Instant::now() + WITHIN;
    while healthy.hits().is_empty() && Instant::now() < deadline {
        uploader.tick(now);
    }
    assert_eq!(healthy.hits().iter().map(|hit| hit.url.as_str()).collect::<Vec<_>>(), vec!["/telemetry/runs/fair-new/producers/2/segments/1"]);
}

#[test]
fn a_pending_upload_does_not_rescan_the_spool() {
    let _runtime = super::super::runtime_lock();
    super::super::delivery::bind_runtime(u64::MAX - 72, "pending-final", "9");
    let root = crate::test_dir::TestDir::new("uksf-upload-pending");
    let client = identity::for_role("client").unwrap();
    let (release, released) = mpsc::channel::<()>();
    let api = ReceiptServer::start(move |_, hit| {
        let _ = released.recv_timeout(WITHIN);
        (200, super::super::receipt_server::receipt(&hit.url, &hit.sha))
    });
    let dir = identity::producer_dir(&root, &client, "pending-run", "3");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("upload.credential"), format!("http://127.0.0.1:{}\npending", api.port)).unwrap();
    plant(&dir, 1, SystemTime::now());
    let mut uploader = Uploader::new(root.to_path_buf()).on_scan_clock();
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let dispatched = Instant::now();
    launched_after(&mut uploader, dispatched, 1);
    let scanned = uploader.scan_started();
    for later in 1..=5 {
        uploader.tick(dispatched + Duration::from_secs(later));
    }
    assert_eq!(uploader.scan_started(), scanned);
    release.send(()).unwrap();
    let deadline = Instant::now() + WITHIN;
    while dir.join("000001.seg.gz").exists() && Instant::now() < deadline {
        uploader.tick(dispatched + Duration::from_secs(6));
    }
    assert!(!dir.join("000001.seg.gz").exists(), "the released upload was not acknowledged");
    assert_eq!(api.count(), 1);
}
