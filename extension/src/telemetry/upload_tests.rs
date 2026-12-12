use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::super::format;
use super::super::identity::Slot;
use super::super::uploader::Uploader;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-upload-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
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
    let mut uploader = Uploader::production(root.to_path_buf());
    uploader.place(root, &slot(), "run1", "7");
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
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
    assert_eq!(url, "/telemetry/runs/run1/producers/7/segments/1");
    assert_eq!(body, b"segment-bytes");
    assert_eq!(sha, format::hex(&format::sha256(&body)));
    assert!(auth.is_none());
    assert!(!path.exists());
    assert!(decoy.exists());
    assert!(uploader.delivery().contains("committed"));
    assert_ne!(uploader.delivery(), "acked");
}

#[test]
fn an_empty_scan_reports_no_delivery() {
    let root = temp("empty");
    let _dir = producer(&root);
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &slot(), "run1", "7");
    uploader.configure("server", "http://127.0.0.1:9", "");
    uploader.tick(Instant::now());
    assert_eq!(uploader.delivery(), "");
    assert_eq!(uploader.acknowledged(), 0);
    assert_ne!(uploader.delivery(), "acked");
}

#[test]
fn a_matching_duplicate_deletes_and_a_mismatch_keeps_the_file() {
    let root = temp("dup");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"again").unwrap();
    let (port, handle) = serve(200, "duplicate");
    uploader(&root, port).tick(Instant::now());
    handle.join().unwrap();
    assert!(!path.exists());

    let root = temp("mismatch");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"keep").unwrap();
    let (port, handle) = serve(200, "mismatch");
    let mut uploader = uploader(&root, port);
    uploader.tick(Instant::now());
    handle.join().unwrap();
    assert!(path.exists());
    assert_eq!(uploader.last_error(), "receipt mismatch");
    assert_eq!(uploader.delivery(), "");
}

#[test]
fn a_conflict_or_error_keeps_the_file() {
    let root = temp("conflict");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"conflict").unwrap();
    let (port, handle) = serve(409, "fixed-409");
    uploader(&root, port).tick(Instant::now());
    handle.join().unwrap();
    assert!(path.exists());
    assert_eq!(fs::read(&path).unwrap(), b"conflict");
    assert!(!root.join("quarantine").exists());

    let root = temp("error");
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"retry-me").unwrap();
    let (port, handle) = serve(500, "fixed-500");
    uploader(&root, port).tick(Instant::now());
    handle.join().unwrap();
    assert!(path.exists());
    assert_eq!(fs::read(&path).unwrap(), b"retry-me");
}

#[test]
fn an_older_launch_of_the_same_slot_is_uploaded() {
    let root = temp("older");
    fs::create_dir_all(super::super::identity::producer_dir(&root, &slot(), "run1", "7")).unwrap();
    let older = super::super::identity::slot_dir(&root, &slot()).join("launch-old").join("run9").join("3");
    fs::create_dir_all(&older).unwrap();
    let path = older.join("000004.seg.gz");
    fs::write(&path, b"old-launch").unwrap();
    let (port, handle) = serve(200, "committed");
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &slot(), "run1", "7");
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    uploader.tick(Instant::now());
    let (url, _, body, _) = handle.join().unwrap();
    assert_eq!(url, "/telemetry/runs/run9/producers/3/segments/4");
    assert_eq!(body, b"old-launch");
    assert!(!path.exists());
}

#[test]
fn discovery_walks_every_launch_and_run_under_the_slot() {
    let root = temp("walk");
    let slot_dir = super::super::identity::slot_dir(&root, &slot());
    let current_a = slot_dir.join("launch-a").join("run1").join("7").join("000001.seg.gz");
    let current_b = slot_dir.join("launch-a").join("run2").join("8").join("000002.seg.gz");
    let older = slot_dir.join("launch-old").join("run9").join("3").join("000004.seg.gz");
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
fn a_conflict_does_not_block_the_next_file() {
    let root = temp("two");
    let dir = producer(&root);
    let first = dir.join("000001.seg.gz");
    let second = dir.join("000002.seg.gz");
    fs::write(&first, b"conflict").unwrap();
    fs::write(&second, b"later").unwrap();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut urls = Vec::new();
        for _ in 0..2 {
            let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
            let url = request.url().to_string();
            let status = if url.ends_with("/1") { 409 } else { 200 };
            let body = if status == 409 { r#"{"error":"different hash"}"#.to_string() } else { receipt(&url, header(&request, "X-Uksf-Sha256").unwrap_or(""), "committed") };
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            request.respond(tiny_http::Response::from_string(body).with_status_code(status)).unwrap();
            urls.push(url);
        }
        urls
    });
    let mut uploader = uploader(&root, port);
    uploader.tick(Instant::now());
    let urls = handle.join().unwrap();
    assert!(urls.iter().any(|url| url.ends_with("/1")));
    assert!(urls.iter().any(|url| url.ends_with("/2")));
    assert!(first.exists());
    assert!(!second.exists());
}

#[test]
fn flush_is_the_current_seal_or_nothing() {
    let _runtime = super::super::runtime_lock();
    let root = temp("bind-a");
    let path = producer(&root).join("000003.seg.gz");
    fs::write(&path, b"final-bytes").unwrap();
    let (port, handle) = serve(200, "committed");
    let mut first = uploader(&root, port);
    super::super::delivery::reset();
    super::super::delivery::expect("run1", "7", 3, &format::hex(&format::sha256(b"final-bytes")));
    first.tick(Instant::now());
    handle.join().unwrap();
    let label = super::flush_label("sealed");
    assert!(label.contains("committed"), "{label}");
    assert!(label.contains(&super::super::format::hex(&super::super::format::sha256(b"final-bytes"))));

    super::super::delivery::reset();
    assert_eq!(super::flush_label("sealed"), "");

    let root = temp("bind-b");
    let final_path = producer(&root).join("000005.seg.gz");
    fs::write(&final_path, b"final-seg").unwrap();
    let older = super::super::identity::slot_dir(&root, &slot()).join("launch-old").join("run9").join("3");
    fs::create_dir_all(&older).unwrap();
    let older_path = older.join("000001.seg.gz");
    fs::write(&older_path, b"older-seg").unwrap();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        for _ in 0..2 {
            let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
            let url = request.url().to_string();
            let sha = header(&request, "X-Uksf-Sha256").unwrap_or("").to_string();
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            request.respond(tiny_http::Response::from_string(receipt(&url, &sha, "committed")).with_status_code(200)).unwrap();
        }
    });
    let mut second = uploader(&root, port);
    super::super::delivery::reset();
    super::super::delivery::expect("run1", "7", 5, &super::super::format::hex(&super::super::format::sha256(b"final-seg")));
    second.tick(Instant::now());
    handle.join().unwrap();
    let kept = super::flush_label("sealed");
    assert!(kept.contains(&super::super::format::hex(&super::super::format::sha256(b"final-seg"))), "{kept}");
    assert!(!kept.contains(&super::super::format::hex(&super::super::format::sha256(b"older-seg"))), "{kept}");
    assert!(!final_path.exists());
    assert!(!older_path.exists());
}
