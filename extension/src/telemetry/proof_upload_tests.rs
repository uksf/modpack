use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use super::identity::{self, Slot};
use super::uploader::Uploader;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-proof-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn slot() -> Slot {
    Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() }
}

fn receipt(url: &str, sha: &str) -> String {
    let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
    format!(
        r#"{{"status":"committed","sha256":"{sha}","run":"{}","producer":{},"segNo":{}}}"#,
        parts.get(2).copied().unwrap_or(""),
        parts.get(4).copied().unwrap_or("0"),
        parts.get(6).copied().unwrap_or("0")
    )
}

fn sha_of(request: &tiny_http::Request) -> String {
    request.headers().iter().find(|item| item.field.equiv("X-Uksf-Sha256")).map(|item| item.value.as_str().to_string()).unwrap_or_default()
}

#[test]
fn a_job_scan_error_is_not_an_empty_queue() {
    let root = temp("jobs");
    let place = slot();
    let slot_dir = identity::slot_dir(&root, &place);
    fs::create_dir_all(slot_dir.parent().unwrap()).unwrap();
    fs::write(&slot_dir, b"x").unwrap();
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &place, "run1", "7");
    uploader.configure("server", "http://127.0.0.1:9", "");
    uploader.tick(Instant::now());
    assert!(!uploader.last_error().is_empty(), "scan error was treated as an empty queue");
}

#[test]
fn discovery_uploads_a_second_run_and_a_newer_older_launch() {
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
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        for _ in 0..3 {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(2)) else { break };
            let url = request.url().to_string();
            let sha = sha_of(&request);
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            let _ = request.respond(tiny_http::Response::from_string(receipt(&url, &sha)).with_status_code(200));
        }
    });
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &place, "run1", "7");
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    for _ in 0..6 {
        uploader.tick(Instant::now());
    }
    let _ = handle.join();
    assert!(!current_a.exists(), "current producer was not uploaded");
    assert!(!current_b.exists(), "second run under the current launch was not uploaded");
    assert!(!older.exists(), "older launch created after the current launch was not uploaded");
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
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut urls = Vec::new();
        for _ in 0..2 {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(2)) else { break };
            let url = request.url().to_string();
            let status = if url.ends_with("/1") { 409 } else { 200 };
            let sha = sha_of(&request);
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            let body = if status == 409 { r#"{"error":"different hash"}"#.to_string() } else { receipt(&url, &sha) };
            let _ = request.respond(tiny_http::Response::from_string(body).with_status_code(status));
            urls.push(url);
        }
        urls
    });
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &slot(), "run1", "7");
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    uploader.tick(Instant::now());
    let urls = handle.join().unwrap();
    assert!(urls.iter().any(|url| url.ends_with("/2")), "409 blocked the next file: {urls:?}");
    assert!(first.exists());
    assert!(!second.exists());
}
