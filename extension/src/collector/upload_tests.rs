use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, UNIX_EPOCH};

use super::super::format;
use super::super::uploader::{Tick, Uploader};

#[path = "upload_recovery_tests.rs"]
mod recovery_tests;

enum Act {
    Commit,
    Duplicate,
    Mismatch,
    Conflict,
    Fail,
    Empty,
    Denied,
}

struct Seen {
    url: String,
    auth: Option<String>,
    sha: String,
    content_type: String,
    put: bool,
    body: Vec<u8>,
}

fn spool(name: &str) -> PathBuf {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!("uksf-upload-{}-{id}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(path.join("run1").join("7")).unwrap();
    path
}

fn seal(root: &Path, name: &str, bytes: &[u8], secs: u64) -> PathBuf {
    let path = root.join("run1").join("7").join(name);
    fs::write(&path, bytes).unwrap();
    fs::File::options().write(true).open(&path).unwrap().set_modified(UNIX_EPOCH + Duration::from_secs(secs)).unwrap();
    path
}

fn header<'a>(request: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    request.headers().iter().find(|item| item.field.equiv(name)).map(|item| item.value.as_str())
}

fn receipt(url: &str, sha: &str, kind: &str) -> String {
    let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
    let run = parts.get(2).copied().unwrap_or("");
    let producer = parts.get(4).copied().unwrap_or("0");
    let producer_json = if producer.parse::<i64>().is_ok() { producer.to_string() } else { format!("\"{producer}\"") };
    let seg = if parts.get(5) == Some(&"manifest") { "null".to_string() } else { parts.get(6).copied().unwrap_or("0").to_string() };
    format!(r#"{{"runId":"{run}","producerId":{producer_json},"segNo":{seg},"sha256":"{sha}","receipt":"{kind}"}}"#)
}

fn serve(actions: Vec<Act>) -> (u16, std::thread::JoinHandle<Vec<Seen>>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut seen = Vec::new();
        for action in actions {
            let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
            let mut body = Vec::new();
            request.as_reader().read_to_end(&mut body).unwrap();
            let url = request.url().to_string();
            let sha = header(&request, "X-Uksf-Sha256").unwrap_or("").to_string();
            seen.push(Seen {
                put: request.method() == &tiny_http::Method::Put,
                auth: header(&request, "Authorization").map(str::to_string),
                content_type: header(&request, "Content-Type").unwrap_or("").to_string(),
                url,
                sha,
                body,
            });
            let (status, payload) = match action {
                Act::Commit => (200, receipt(&seen.last().unwrap().url, &seen.last().unwrap().sha, "committed")),
                Act::Duplicate => (200, receipt(&seen.last().unwrap().url, &seen.last().unwrap().sha, "duplicate")),
                Act::Mismatch => (200, receipt(&seen.last().unwrap().url, "00", "committed")),
                Act::Conflict => (409, r#"{"error":"identityConflict"}"#.to_string()),
                Act::Fail => (500, String::new()),
                Act::Empty => (204, String::new()),
                Act::Denied => (401, r#"{"error":"unauthorized"}"#.to_string()),
            };
            let response = tiny_http::Response::from_string(payload).with_status_code(status);
            request.respond(response).unwrap();
        }
        seen
    });
    (port, handle)
}

fn uploader(root: &Path, port: u16, role: &str, token: &str) -> Uploader {
    super::super::recover::own(&root.join("run1").join("7")).unwrap();
    if role == "client" && !token.is_empty() {
        super::super::credential::write(&root.join("run1").join("7"), token).unwrap();
    }
    let mut uploader = Uploader::immediate(root.to_path_buf());
    uploader.configure(role, &format!("http://127.0.0.1:{port}"), token);
    uploader
}

#[test]
fn committed_receipt_deletes_the_segment() {
    let root = spool("commit");
    let path = seal(&root, "000001.seg", b"segment-bytes", 1_000);
    let (port, handle) = serve(vec![Act::Commit]);
    let mut uploader = uploader(&root, port, "server", "secret");
    uploader.tick(Instant::now());
    let seen = handle.join().unwrap();
    assert!(!path.exists());
    assert_eq!(uploader.acknowledged(), 1);
    assert!(seen[0].put);
    assert!(seen[0].url.ends_with("/collector/runs/run1/producers/7/segments/1"));
    assert_eq!(seen[0].content_type, "application/octet-stream");
    assert_eq!(seen[0].sha, format::hex(&format::sha256(&seen[0].body)));
    assert_eq!(seen[0].body, b"segment-bytes");
    assert!(seen[0].auth.is_none());
}

#[test]
fn duplicate_receipt_deletes_the_segment() {
    let root = spool("dup");
    let path = seal(&root, "000001.seg", b"again", 1_000);
    let (port, handle) = serve(vec![Act::Duplicate]);
    uploader(&root, port, "server", "").tick(Instant::now());
    handle.join().unwrap();
    assert!(!path.exists());
}

#[test]
fn mismatched_receipt_keeps_the_segment() {
    let root = spool("mismatch");
    let path = seal(&root, "000001.seg", b"keep", 1_000);
    let (port, handle) = serve(vec![Act::Mismatch]);
    let mut uploader = uploader(&root, port, "server", "");
    uploader.tick(Instant::now());
    handle.join().unwrap();
    assert!(path.exists());
    assert_eq!(uploader.last_error(), "receipt mismatch");
    assert_eq!(uploader.acknowledged(), 0);
}

#[test]
fn empty_success_keeps_the_segment() {
    let root = spool("empty");
    let path = seal(&root, "000001.seg", b"keep", 1_000);
    let (port, handle) = serve(vec![Act::Empty]);
    uploader(&root, port, "server", "").tick(Instant::now());
    handle.join().unwrap();
    assert!(path.exists());
}

#[test]
fn identity_conflict_moves_the_segment_to_quarantine() {
    let root = spool("conflict");
    let blocked = seal(&root, "000001.seg", b"conflict", 1_000);
    let next = seal(&root, "000002.seg", b"next", 2_000);
    let (port, handle) = serve(vec![Act::Conflict, Act::Commit]);
    let mut uploader = uploader(&root, port, "hc", "secret");
    let now = Instant::now();
    uploader.tick(now);
    uploader.tick(now);
    let seen = handle.join().unwrap();
    assert!(!blocked.exists());
    assert!(!next.exists());
    assert!(seen[0].auth.is_none());
    let quarantined = fs::read_dir(root.join("quarantine")).unwrap().map(|entry| entry.unwrap().path()).collect::<Vec<_>>();
    assert_eq!(quarantined.len(), 1);
    assert_eq!(fs::read(&quarantined[0]).unwrap(), b"conflict");
}

#[test]
fn server_error_then_committed_retries_and_deletes() {
    let root = spool("retry");
    let path = seal(&root, "000001.seg", b"retry-me", 1_000);
    let (port, handle) = serve(vec![Act::Fail, Act::Commit]);
    let mut uploader = uploader(&root, port, "server", "");
    let now = Instant::now();
    uploader.tick(now);
    assert!(path.exists());
    assert!(matches!(uploader.tick(now + Duration::from_millis(500)), Tick::Waiting(_)));
    assert!(path.exists());
    uploader.tick(now + Duration::from_secs(2));
    handle.join().unwrap();
    assert!(!path.exists());
    assert_eq!(uploader.acknowledged(), 1);
}

#[test]
fn bearer_header_is_sent_only_for_the_client_role() {
    let root = spool("bearer");
    seal(&root, "000001.seg", b"client", 1_000);
    seal(&root, "000002.seg", b"server", 2_000);
    seal(&root, "000003.seg", b"hc", 3_000);
    let (port, handle) = serve(vec![Act::Commit, Act::Commit, Act::Commit]);
    let base_port = port;
    let mut uploader = uploader(&root, base_port, "client", "secret");
    let now = Instant::now();
    uploader.tick(now);
    uploader.configure("server", &format!("http://127.0.0.1:{base_port}"), "secret");
    uploader.tick(now);
    uploader.configure("hc", &format!("http://127.0.0.1:{base_port}"), "secret");
    uploader.tick(now);
    let seen = handle.join().unwrap();
    assert_eq!(seen[0].auth.as_deref(), Some("Bearer secret"));
    assert!(seen[1].auth.is_none());
    assert!(seen[2].auth.is_none());
}

#[test]
fn unauthorized_keeps_the_file_and_marks_token_rejected() {
    let root = spool("denied");
    let path = seal(&root, "000001.seg", b"wait", 1_000);
    let (port, handle) = serve(vec![Act::Denied]);
    let mut uploader = uploader(&root, port, "client", "secret");
    uploader.tick(Instant::now());
    handle.join().unwrap();
    assert!(path.exists());
    assert_eq!(uploader.token_state(), "tokenRejected");
    assert_eq!(uploader.last_error(), "http 401");
}

#[test]
fn fresh_uploader_sends_leftover_sealed_segments() {
    let root = spool("leftover");
    seal(&root, "000001.seg", b"old-seg", 1_000);
    seal(&root, "manifest.json", b"{\"final\":true}", 2_000);
    let (port, handle) = serve(vec![Act::Commit, Act::Commit]);
    let mut uploader = Uploader::immediate(root.clone());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "leftover-token");
    let now = Instant::now();
    uploader.tick(now);
    uploader.tick(now);
    let seen = handle.join().unwrap();
    assert_eq!(seen[0].url, "/collector/runs/run1/producers/7/segments/1");
    assert_eq!(seen[1].url, "/collector/runs/run1/producers/7/manifest");
    assert!(seen.iter().all(|item| item.auth.is_none()));
    assert!(!root.join("run1/7/000001.seg").exists());
    assert!(!root.join("run1/7/manifest.json").exists());
}

#[test]
fn clock_offset_aligns_local_time_to_the_server_sample() {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
        assert_eq!(request.url(), "/collector/time");
        request.respond(tiny_http::Response::from_string(r#"{"utcMs":5000}"#)).unwrap();
    });
    let (offset, rtt) = super::sample_clock(&format!("http://127.0.0.1:{port}")).unwrap();
    handle.join().unwrap();
    assert!(rtt < 5_000);
    let aligned = super::super::clock::utc_now_ms() + offset;
    assert!((aligned - 5_000).abs() < 5_000);
}

#[test]
fn string_producer_directory_is_not_uploaded() {
    let root = spool("textid");
    let dir = root.join("run1").join("server-server");
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join("000001.seg");
    fs::write(&path, b"text-id").unwrap();
    let mut uploader = Uploader::immediate(root);
    uploader.configure("server", "http://127.0.0.1:9", "");
    uploader.tick(Instant::now());
    assert!(path.exists());
    assert_eq!(uploader.acknowledged(), 0);
}

#[test]
fn flush_acks_only_a_sealed_empty_current_scan() {
    let now = Instant::now();
    let deadline = Some(now + Duration::from_secs(5));
    assert_eq!(super::judge(None, "sealed", 0, true, now), "idle");
    assert_eq!(super::judge(deadline, "sealed", 0, true, now), "acked");
    assert_eq!(super::judge(deadline, "sealing", 0, true, now), "pending");
    assert_eq!(super::judge(deadline, "sealed", 1, true, now), "pending");
    assert_eq!(super::judge(deadline, "sealed", 0, false, now), "pending");
    assert_eq!(super::judge(deadline, "sealed", 1, true, now + Duration::from_secs(5)), "timeout");
}
