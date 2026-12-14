use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::disk;
use super::identity;
use super::layout::faults;
use super::spool::{Limits, Session};
use super::uploader::Uploader;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-isolation-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",1,2,3,0,0,0,0,0,0,"amov","STAND","",1]]"#)
}

fn client_session(root: &Path) -> Session {
    let slot = identity::for_role("client").unwrap();
    Session::open(root, &slot, "current", "9", "client", Limits { block_age: Duration::ZERO, ..Limits::for_role("client") }).unwrap()
}

fn plant(root: &Path, run: &str, producer: &str, bytes: &[u8]) -> PathBuf {
    let dir = root.join(run).join(producer);
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("upload.token"), b"token").unwrap();
    let path = dir.join("000001.seg.gz");
    fs::write(&path, bytes).unwrap();
    path
}

fn accept(count: usize) -> (u16, std::thread::JoinHandle<Vec<String>>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        let mut urls = Vec::new();
        while urls.len() < count {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(5)) else { break };
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            let url = request.url().to_string();
            let sha = request.headers().iter().find(|item| item.field.equiv("X-Uksf-Sha256")).map(|item| item.value.as_str().to_string()).unwrap();
            let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
            let body = format!(r#"{{"status":"committed","sha256":"{sha}","run":"{}","producer":{},"segNo":{}}}"#, parts[2], parts[4], parts[6]);
            request.respond(tiny_http::Response::from_string(body)).unwrap();
            urls.push(url);
        }
        urls
    });
    (port, handle)
}

fn client_uploader(root: &Path, port: u16) -> Uploader {
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.configure("client", &format!("http://127.0.0.1:{port}"), "");
    uploader
}

#[test]
fn a_client_row_seals_beside_an_unreadable_host_tree() {
    let root = temp("host");
    let host = root.join("srv");
    fs::create_dir_all(host.join("dedi/launch-a/run1/1")).unwrap();
    faults::deny(&host);
    let mut session = client_session(&root);
    let pushed = session.push("[1,2,3,4]", &rows("kept"));
    let done = session.seal();
    faults::allow(&host);
    assert!(pushed.is_ok(), "{pushed:?}");
    let done = done.unwrap();
    assert_eq!((done.segments, done.dropped), (1, 0));
    assert!(root.join("current/9/000001.seg.gz").exists());
}

#[test]
fn a_vanishing_run_or_producer_does_not_stop_a_healthy_upload() {
    let root = temp("vanish");
    let place = identity::Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() };
    let launch = identity::launch_dir(&root, &place);
    let healthy = plant(&launch, "run1", "7", b"healthy");
    plant(&launch, "gone", "3", b"run");
    let lost = plant(&launch, "run2", "4", b"producer");
    faults::vanish(&launch.join("gone"));
    faults::vanish(lost.parent().unwrap());
    let (port, handle) = accept(1);
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place);
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    uploader.tick(Instant::now());
    let urls = handle.join().unwrap();
    assert_eq!(urls, ["/telemetry/runs/run1/producers/7/segments/1"]);
    assert!(!healthy.exists());
}

#[test]
fn an_unreadable_client_producer_blocks_admission_but_not_healthy_receipts() {
    let root = temp("denied");
    let healthy = plant(&root, "run1", "7", b"healthy");
    let denied = root.join("run1").join("5");
    fs::create_dir_all(&denied).unwrap();
    faults::deny(&denied);
    let (port, handle) = accept(1);
    let mut uploader = client_uploader(&root, port);
    uploader.tick(Instant::now());
    let urls = handle.join().unwrap();
    let mut session = client_session(&root);
    let pushed = session.push("[1,2,3,4]", &rows("unknown"));
    faults::allow(&denied);
    assert_eq!(urls, ["/telemetry/runs/run1/producers/7/segments/1"]);
    assert_eq!(uploader.acknowledged(), 1);
    assert!(!healthy.exists());
    assert!(pushed.as_ref().is_err_and(disk::is_inventory), "unknown bytes were treated as free capacity: {pushed:?}");
    assert_eq!(session.dropped(), 0);
    assert!(!root.join("current/9/000001.open").exists());
}
