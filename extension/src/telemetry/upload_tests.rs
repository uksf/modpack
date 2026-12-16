use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::super::format;
use super::super::identity::Slot;
use super::super::uploader::Uploader;
use super::drain_fixture::until_settled;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-upload-{name}"))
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
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(root, &slot());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"));
    uploader
}

fn header<'a>(request: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    request.headers().iter().find(|item| item.field.equiv(name)).map(|item| item.value.as_str())
}

type Captured = (String, String, Vec<u8>, Option<String>);

fn serve(status: u16, kind: &'static str) -> (u16, std::thread::JoinHandle<Captured>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
        let mut bytes = Vec::new();
        request.as_reader().read_to_end(&mut bytes).unwrap();
        let url = request.url().to_string();
        let sha = header(&request, "X-Uksf-Sha256").unwrap_or("").to_string();
        let auth = header(&request, "Authorization").map(str::to_string);
        let payload = if kind == "fixed-409" {
            r#"{"error":"different hash"}"#.to_string()
        } else if kind == "fixed-500" {
            String::new()
        } else if kind == "mismatch" {
            receipt(&url, "00", "committed")
        } else {
            receipt(&url, &sha, kind)
        };
        request.respond(tiny_http::Response::from_string(payload).with_status_code(status)).unwrap();
        (url, sha, bytes, auth)
    });
    (port, handle)
}

fn receipt(url: &str, sha: &str, status: &str) -> String {
    let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
    let run = parts.get(2).copied().unwrap_or("");
    let producer = parts.get(4).copied().unwrap_or("0");
    let seg = parts.get(6).copied().unwrap_or("0");
    format!(r#"{{"status":"{status}","sha256":"{sha}","run":"{run}","producer":{producer},"segNo":{seg}}}"#)
}

#[test]
fn a_file_at_slot_launch_run_producer_is_uploaded() {
    let root = temp("depth");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"segment-bytes").unwrap();
    let decoy = root.join("run1").join("7").join("000001.seg.gz");
    fs::create_dir_all(decoy.parent().unwrap()).unwrap();
    fs::write(&decoy, b"wrong-depth").unwrap();
    let (port, handle) = serve(200, "committed");
    let mut uploader = uploader(&root, port);
    uploader.tick(Instant::now());
    let (url, sha, body, auth) = handle.join().unwrap();
    until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |uploader| {
        (path.exists() || uploader.acknowledged() != 1).then(|| format!("{} was not acknowledged and deleted", path.display()))
    });
    assert_eq!(url, "/telemetry/runs/run1/producers/7/segments/1");
    assert_eq!(body, b"segment-bytes");
    assert_eq!(sha, format::hex(&format::sha256(&body)));
    assert!(auth.is_none());
    assert!(!path.exists());
    assert!(decoy.exists());
    assert_eq!(uploader.acknowledged(), 1);
}

#[test]
fn an_empty_scan_reports_no_delivery() {
    let root = temp("empty");
    let _dir = producer(&root);
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot());
    uploader.configure("server", "http://127.0.0.1:9");
    uploader.tick(Instant::now());
    assert_eq!(uploader.acknowledged(), 0);
}

#[test]
fn a_matching_duplicate_deletes_and_a_mismatch_keeps_the_file() {
    let root = temp("dup");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"again").unwrap();
    let (port, handle) = serve(200, "duplicate");
    let mut duplicate_uploader = uploader(&root, port);
    duplicate_uploader.tick(Instant::now());
    handle.join().unwrap();
    until_settled(&mut duplicate_uploader, Instant::now(), Duration::from_secs(10), |_| path.exists().then(|| format!("duplicate {} was not deleted", path.display())));
    assert!(!path.exists());

    let root = temp("mismatch");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"keep").unwrap();
    let (port, handle) = serve(200, "mismatch");
    let mut uploader = uploader(&root, port);
    uploader.tick(Instant::now());
    handle.join().unwrap();
    until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |uploader| (uploader.last_error() != "receipt mismatch").then(|| format!("mismatch for {} was not settled: {}", path.display(), uploader.last_error())));
    assert!(path.exists());
    assert_eq!(uploader.last_error(), "receipt mismatch");
    assert_eq!(uploader.acknowledged(), 0);
}

#[test]
fn a_conflict_or_error_keeps_the_file() {
    let root = temp("conflict");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"conflict").unwrap();
    let (port, handle) = serve(409, "fixed-409");
    let mut conflict = uploader(&root, port);
    conflict.tick(Instant::now());
    handle.join().unwrap();
    until_settled(&mut conflict, Instant::now(), Duration::from_secs(10), |uploader| (uploader.last_error() != "http 409").then(|| format!("conflict for {} did not settle: {}", path.display(), uploader.last_error())));
    assert!(path.exists());
    assert_eq!(fs::read(&path).unwrap(), b"conflict");

    let root = temp("error");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"retry-me").unwrap();
    let (port, handle) = serve(500, "fixed-500");
    let mut error = uploader(&root, port);
    error.tick(Instant::now());
    handle.join().unwrap();
    until_settled(&mut error, Instant::now(), Duration::from_secs(10), |uploader| (uploader.last_error() != "http 500").then(|| format!("error for {} did not settle: {}", path.display(), uploader.last_error())));
    assert!(path.exists());
    assert_eq!(fs::read(&path).unwrap(), b"retry-me");
}

#[test]
fn a_server_does_not_upload_an_earlier_launch() {
    let root = temp("older");
    fs::create_dir_all(super::super::identity::producer_dir(&root, &slot(), "run1", "7")).unwrap();
    let older = super::super::identity::slot_dir(&root, &slot()).join("launch-old").join("run9").join("3");
    fs::create_dir_all(&older).unwrap();
    let path = older.join("000004.seg.gz");
    fs::write(&path, b"old-launch").unwrap();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot());
    uploader.configure("server", "http://127.0.0.1:9");
    uploader.tick(Instant::now());
    assert_eq!(fs::read(&path).unwrap(), b"old-launch");
}

#[test]
fn discovery_walks_runs_and_producers_under_the_client_root() {
    let root = temp("walk");
    let slot_dir = root.clone();
    let current_a = slot_dir.join("run1").join("7").join("000001.seg.gz");
    let current_b = slot_dir.join("run2").join("8").join("000002.seg.gz");
    let older = slot_dir.join("run9").join("3").join("000004.seg.gz");
    for path in [&current_a, &current_b, &older] {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, b"seg").unwrap();
    }
    let names = super::super::queue::list_jobs(&slot_dir).unwrap().into_iter().map(|job| job.path).collect::<Vec<_>>();
    assert!(names.contains(&current_a));
    assert!(names.contains(&current_b));
    assert!(names.contains(&older));
    assert_eq!(names.len(), 3);
}

#[test]
fn flush_is_the_current_seal_or_nothing() {
    let _runtime = super::super::runtime_lock();
    let delivery = super::super::delivery::SealId { run: "run1".into(), producer: "7".into(), seg_no: 3, sha: format::hex(&format::sha256(b"final-bytes")) };
    let root = temp("bind-a");
    let path = producer(&root).join("000003.seg.gz");
    fs::write(&path, b"final-bytes").unwrap();
    let older = super::super::identity::slot_dir(&root, &slot()).join("launch-old").join("run9").join("3");
    fs::create_dir_all(&older).unwrap();
    fs::write(older.join("000001.seg.gz"), b"older-seg").unwrap();
    let (port, handle) = serve(200, "committed");
    super::super::delivery::bind_runtime(u64::MAX - 1, "run1", "7");
    super::super::delivery::expect(u64::MAX - 1, delivery.clone());
    let mut uploader = uploader(&root, port);
    uploader.tick(Instant::now());
    handle.join().unwrap();
    until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |_| super::super::delivery::receipt_for(u64::MAX - 1).is_empty().then(|| format!("final receipt for {} was not observed", path.display())));
    let flushed = super::super::delivery::receipt_for(u64::MAX - 1);
    assert!(flushed.contains("committed") && flushed.contains(&delivery.sha), "{flushed}");
    assert_eq!(fs::read(older.join("000001.seg.gz")).unwrap(), b"older-seg");

    super::super::delivery::bind_runtime(u64::MAX - 2, "run1", "7");
    assert_eq!(super::super::delivery::receipt_for(u64::MAX - 2), "");
    super::super::delivery::expect(u64::MAX - 2, delivery);
    assert_eq!(super::super::delivery::receipt_for(u64::MAX - 2), "", "a replacement runtime inherited the previous receipt");
}
