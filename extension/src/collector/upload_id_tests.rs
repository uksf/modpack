use std::fs;
use std::path::PathBuf;
use std::time::{Duration, UNIX_EPOCH};

use super::super::queue::{self, Job, Outcome};
use super::super::recover::{self, DirLock};
use super::super::uploader::Uploader;
use std::time::Instant;

fn reject_root() -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-upload-reject-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(path.join("run1").join("server-server")).unwrap();
    path
}

#[test]
fn mock_server_rejects_a_non_integer_producer_path() {
    let root = reject_root();
    let path = root.join("run1").join("server-server").join("000001.seg");
    fs::write(&path, b"not-an-integer").unwrap();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
        let mut body = Vec::new();
        request.as_reader().read_to_end(&mut body).unwrap();
        let url = request.url().to_string();
        let producer = url.split('/').nth(5).unwrap_or("").to_string();
        let rejected = producer.parse::<i32>().map(|id| id.to_string() != producer).unwrap_or(true);
        let status = if rejected { 404 } else { 200 };
        request.respond(tiny_http::Response::from_string("rejected").with_status_code(status)).unwrap();
        (url, rejected, body)
    });
    let job = Job {
        path: path.clone(),
        run_id: "run1".to_string(),
        producer_id: "server-server".to_string(),
        seg_no: Some(1),
        modified: UNIX_EPOCH,
    };
    let outcome = queue::send(&format!("http://127.0.0.1:{port}"), &root, &job, None);
    let (url, rejected, body) = handle.join().unwrap();
    assert!(rejected);
    assert!(url.contains("/producers/server-server/segments/1"));
    assert_eq!(body, b"not-an-integer");
    assert!(matches!(outcome, Outcome::Retry { .. }));
    assert!(path.exists());
}

fn locked_spool() -> PathBuf {
    let root = std::env::temp_dir().join(format!("uksf-lock-test-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
    fs::create_dir_all(root.join("run1").join("7")).unwrap();
    fs::create_dir_all(root.join("run1").join("8")).unwrap();
    fs::write(root.join("run1").join("7").join("000001.seg"), b"own").unwrap();
    fs::write(root.join("run1").join("8").join("000001.seg"), b"other").unwrap();
    root
}

#[test]
fn server_takes_over_free_lock_and_leaves_held_lock_alone() {
    let root = locked_spool();
    let abandoned = DirLock::try_acquire(&root.join("run1").join("7")).unwrap().unwrap();
    drop(abandoned);
    let held = DirLock::try_acquire(&root.join("run1").join("8")).unwrap().unwrap();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let thread = std::thread::spawn(move || {
        let request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
        let url = request.url().to_string();
        let sha = request.headers().iter().find(|header| header.field.equiv("X-Uksf-Sha256")).unwrap().value.as_str().to_string();
        let body = format!(r#"{{"runId":"run1","producerId":7,"segNo":1,"sha256":"{sha}","receipt":"committed"}}"#);
        request.respond(tiny_http::Response::from_string(body)).unwrap();
        url
    });
    let mut uploader = Uploader::immediate(root.clone());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    uploader.tick(Instant::now());
    assert_eq!(thread.join().unwrap(), "/collector/runs/run1/producers/7/segments/1");
    assert!(!root.join("run1/7/000001.seg").exists());
    assert!(root.join("run1/8/000001.seg").exists());
    drop(held);
    let _ = fs::remove_dir_all(root);
}

#[test]
fn client_scans_old_and_owned_producers() {
    let root = locked_spool();
    let _owned = recover::own(&root.join("run1").join("7")).unwrap();
    let mut uploader = Uploader::immediate(root.clone());
    uploader.configure("client", "", "token");
    uploader.tick(Instant::now());
    assert_eq!(uploader.pending, 2);
    assert!(root.join("run1/8/000001.seg").exists());
}

