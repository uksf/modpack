use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use super::super::identity::{self, Slot};
use super::super::upload_pace::{self, Pace};
use super::super::uploader::Uploader;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-retry-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: "launch-a".to_string() }
}

fn producer(root: &Path) -> PathBuf {
    let dir = identity::producer_dir(root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn header<'a>(request: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    request.headers().iter().find(|item| item.field.equiv(name)).map(|item| item.value.as_str())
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

fn serve_ok() -> (u16, std::thread::JoinHandle<()>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(5)) else { return };
        let url = request.url().to_string();
        let sha = header(&request, "X-Uksf-Sha256").unwrap_or("").to_string();
        let _ = request.as_reader().read_to_end(&mut Vec::new());
        let _ = request.respond(tiny_http::Response::from_string(receipt(&url, &sha)).with_status_code(200));
    });
    (port, handle)
}

fn serve_two_rejections_then_ok() -> (u16, std::sync::Arc<AtomicUsize>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let hits = std::sync::Arc::new(AtomicUsize::new(0));
    let count = std::sync::Arc::clone(&hits);
    std::thread::spawn(move || {
        for _ in 0..3 {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(5)) else { break };
            let attempt = count.fetch_add(1, Ordering::SeqCst) + 1;
            let url = request.url().to_string();
            let sha = header(&request, "X-Uksf-Sha256").unwrap_or("").to_string();
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            let (status, body) = if attempt < 3 { (401, String::new()) } else { (200, receipt(&url, &sha)) };
            let _ = request.respond(tiny_http::Response::from_string(body).with_status_code(status));
        }
    });
    (port, hits)
}

#[test]
fn listing_failure_uploads_at_the_two_second_retry_not_the_fallback() {
    let root = temp("list");
    let blocked = root.join("srv").join("dedi");
    fs::create_dir_all(blocked.parent().unwrap()).unwrap();
    fs::write(&blocked, b"not-a-directory").unwrap();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot());
    uploader.configure("server", "http://127.0.0.1:9", "");
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "listing failure of {} did not scan", blocked.display());
    fs::remove_file(&blocked).unwrap();
    let path = producer(&root).join("000001.seg.gz");
    fs::write(&path, b"after-list-failure").unwrap();
    let (port, handle) = serve_ok();
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    let early = now + Duration::from_secs(2) - Duration::from_millis(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, early, generation).is_none(), "scanned {} before the 2s listing retry", path.display());
    assert!(path.exists(), "uploaded {} before the 2s listing retry", path.display());
    let retried = upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(2), generation);
    assert!(retried.is_some(), "2s listing retry did not scan {}; fallback is 5s and no fresh signal", path.display());
    handle.join().expect("upload server failed");
    assert!(!path.exists(), "2s listing retry did not upload {}", path.display());
    assert_eq!(uploader.acknowledged(), 1, "2s listing retry of {} was not a delivery", path.display());
}

#[test]
fn aged_rejection_does_not_hide_the_later_auth_deadline() {
    let _runtime = super::super::runtime_lock();
    let root = temp("auth");
    let client = identity::for_role("client").unwrap();
    let aged = identity::producer_dir(&root, &client, "run-a", "1").join("000001.seg.gz");
    fs::create_dir_all(aged.parent().unwrap()).unwrap();
    fs::write(&aged, b"aged").unwrap();
    fs::write(aged.parent().unwrap().join("upload.token"), b"token-a").unwrap();
    let (port, hits) = serve_two_rejections_then_ok();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &client);
    uploader.configure("client", &format!("http://127.0.0.1:{port}"), "");
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "first scan skipped {}", aged.display());
    assert_eq!(hits.load(Ordering::SeqCst), 1, "rejected producer {} did not PUT", aged.display());
    let age = Duration::from_secs(3 * 86400 + 60);
    super::super::retain::set_age(&aged, age).unwrap();
    super::super::retain::set_age(&aged.parent().unwrap().join("upload.token"), age).unwrap();
    let later = identity::producer_dir(&root, &client, "run-b", "2").join("000001.seg.gz");
    fs::create_dir_all(later.parent().unwrap()).unwrap();
    fs::write(&later, b"later").unwrap();
    fs::write(later.parent().unwrap().join("upload.token"), b"token-b").unwrap();
    let removed_at = now + Duration::from_secs(10);
    assert!(upload_pace::service(&mut uploader, &mut pace, removed_at, generation).is_some(), "retention scan skipped {}", aged.display());
    assert!(!aged.exists(), "retention left rejected producer {}", aged.display());
    assert_eq!(hits.load(Ordering::SeqCst), 2, "later producer {} did not take its rejecting PUT", later.display());
    let auth_at = removed_at + Duration::from_secs(60);
    let between = auth_at - upload_pace::FALLBACK + Duration::from_secs(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, between, generation).is_some(), "fallback before {} auth deadline did not scan", later.display());
    assert_eq!(hits.load(Ordering::SeqCst), 2, "fallback scan sent {} before its auth deadline", later.display());
    assert!(later.exists(), "fallback scan deleted {}", later.display());
    let early = auth_at - Duration::from_millis(1);
    assert!(upload_pace::service(&mut uploader, &mut pace, early, generation).is_none(), "scanned {} before its auth deadline", later.display());
    let sent = upload_pace::service(&mut uploader, &mut pace, auth_at, generation);
    assert!(sent.is_some(), "auth deadline did not scan {}; next fallback is later and no fresh signal", later.display());
    assert_eq!(hits.load(Ordering::SeqCst), 3, "auth deadline did not PUT {}", later.display());
    assert!(!later.exists(), "auth deadline did not upload {}", later.display());
    assert_eq!(uploader.acknowledged(), 1, "auth deadline of {} was not a delivery", later.display());
}

#[test]
fn a_rejection_survives_a_scan_that_misses_its_producer() {
    let _runtime = super::super::runtime_lock();
    let root = temp("hidden");
    let client = identity::for_role("client").unwrap();
    let dir = identity::producer_dir(&root, &client, "run-a", "1");
    let segment = dir.join("000001.seg.gz");
    fs::create_dir_all(&dir).unwrap();
    fs::write(&segment, b"segment").unwrap();
    fs::write(dir.join("upload.token"), b"token-a").unwrap();
    let (port, hits) = serve_two_rejections_then_ok();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &client);
    uploader.configure("client", &format!("http://127.0.0.1:{port}"), "");
    let now = Instant::now();
    let mut pace = Pace::new(now);
    let generation = pace.seen();
    assert!(upload_pace::service(&mut uploader, &mut pace, now, generation).is_some(), "first scan skipped {}", segment.display());
    assert_eq!(hits.load(Ordering::SeqCst), 1, "producer {} did not take its rejecting PUT", segment.display());
    let hidden = dir.with_extension("hidden");
    fs::rename(&dir, &hidden).unwrap();
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(1), generation + 1).is_some(), "wake did not scan while {} was hidden", dir.display());
    fs::rename(&hidden, &dir).unwrap();
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(2), generation + 2).is_some(), "wake did not scan after {} returned", dir.display());
    assert_eq!(hits.load(Ordering::SeqCst), 1, "producer {} sent a PUT before its auth deadline after a scan missed it", segment.display());
    assert!(upload_pace::service(&mut uploader, &mut pace, now + Duration::from_secs(60), generation + 2).is_some(), "auth deadline did not scan {}", segment.display());
    assert_eq!(hits.load(Ordering::SeqCst), 2, "auth deadline did not PUT {}", segment.display());
}
