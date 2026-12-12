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
    let root = std::env::temp_dir().join(format!("uksf-f5-token-{}", std::process::id()));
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
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &place, "run1", "2");
    uploader.configure("client", &base, "memory-token");
    uploader.tick(std::time::Instant::now());
    assert!(uploader.last_error().contains("409"), "{}", uploader.last_error());
    assert!(!missing.join("upload.token").exists(), "missing producer gained a token");

    let saved = {
        let config = super::lock(&super::CONFIG);
        (config.root.clone(), config.role.clone(), config.token.clone(), config.server.clone(), config.slot.clone(), config.launch.clone())
    };
    let saved_error = super::lock(&super::LAST_ERROR).clone();
    {
        let mut config = super::lock(&super::CONFIG);
        config.role = "client".into();
        config.token = "memory-token".into();
        config.root = root;
        config.server = "srv".into();
        config.slot = "client".into();
        config.launch = "launch-a".into();
    }
    *super::lock(&super::LAST_ERROR) = uploader.last_error().to_string();
    let status = super::format_status("open", 0, 0, "", 0, 0, "");
    {
        let mut config = super::lock(&super::CONFIG);
        config.root = saved.0;
        config.role = saved.1;
        config.token = saved.2;
        config.server = saved.3;
        config.slot = saved.4;
        config.launch = saved.5;
    }
    *super::lock(&super::LAST_ERROR) = saved_error;

    assert_eq!(field(&status, 7), "http 409", "{status}");
    assert_eq!(field(&status, 8), "missing", "{status}");
}
