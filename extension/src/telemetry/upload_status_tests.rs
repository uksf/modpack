use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::super::identity::Slot;
use super::super::uploader::Uploader;

fn field(status: &str, index: usize) -> String {
    status.trim_start_matches('[').trim_end_matches(']').split(',').nth(index).unwrap_or("").trim_matches('"').to_string()
}

struct Reply(Arc<Mutex<Vec<String>>>);

impl Drop for Reply {
    fn drop(&mut self) {
        let _ = self.0.lock().map(|mut lines| lines.clear());
    }
}

fn serve(status: u16, body: &'static [u8]) -> (String, Reply) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen = Arc::new(Mutex::new(Vec::new()));
    let record = Arc::clone(&seen);
    std::thread::spawn(move || {
        let (mut socket, _) = listener.accept().unwrap();
        socket.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        let mut request = Vec::new();
        let mut buf = [0; 1024];
        while let Ok(n) = socket.read(&mut buf) {
            if n == 0 {
                break;
            }
            request.extend_from_slice(&buf[..n]);
            if request.windows(4).any(|window| window == b"\r\n\r\n") {
                break;
            }
        }
        let text = String::from_utf8_lossy(&request);
        if let Some(path) = text.split_whitespace().nth(1) {
            record.lock().unwrap().push(path.to_string());
        }
        let _ = socket.write_all(format!("HTTP/1.1 {status} no\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).as_bytes());
        let _ = socket.write_all(body);
    });
    (format!("http://127.0.0.1:{port}"), Reply(seen))
}

fn client_slot(launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: "client".into(), launch: launch.into() }
}

#[test]
fn missing_token_survives_another_upload_error() {
    let _runtime = super::super::runtime_lock();
    let root = std::env::temp_dir().join(format!("uksf-status-token-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let place = client_slot("launch-a");
    let missing = super::super::identity::producer_dir(&root, &place, "run1", "2");
    let posted = super::super::identity::producer_dir(&root, &place, "run1", "7");
    fs::create_dir_all(&missing).unwrap();
    fs::create_dir_all(&posted).unwrap();
    fs::write(missing.join("000001.seg.gz"), b"segment").unwrap();
    fs::write(posted.join("000001.seg.gz"), b"segment").unwrap();
    fs::write(posted.join("upload.token"), "disk-token").unwrap();
    let (base, _reply) = serve(409, b"no");
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place);
    uploader.configure("client", &base, "memory-token");
    uploader.tick(std::time::Instant::now());
    assert!(uploader.last_error().contains("409"), "{}", uploader.last_error());
    assert!(!missing.join("upload.token").exists(), "missing producer gained a token");

    {
        let mut published = super::lock(&super::PUBLISHED);
        published.role = "client".into();
        published.token_present = true;
    }
    super::publish(&uploader);
    let status = super::format_status(&super::Writer::idle(), "");

    assert_eq!(field(&status, 7), "http 409", "{status}");
    assert_eq!(field(&status, 8), "missing", "{status}");
}

#[test]
fn status_returns_while_the_spool_boundary_is_held() {
    let _runtime = super::super::runtime_lock();
    let (held_tx, held_rx) = std::sync::mpsc::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
    let holder = std::thread::spawn(move || {
        super::super::owner::publication(|| {
            held_tx.send(()).unwrap();
            let _ = release_rx.recv_timeout(Duration::from_secs(5));
        })
    });
    held_rx.recv().unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || tx.send(super::super::telemetry_status()).unwrap());
    let status = rx.recv_timeout(Duration::from_secs(2));
    release_tx.send(()).unwrap();
    holder.join().unwrap();
    assert!(status.is_ok(), "status waited for the spool boundary");
}
