use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::time::{Duration, UNIX_EPOCH};

use super::super::queue::{self, Job, Outcome};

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
