use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::super::identity::{self, Slot};
use super::super::uploader::Uploader;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("spool-leftover-{name}"))
}

fn file(root: &Path, run: &str, producer: &str, age: Duration) -> PathBuf {
    let dir = root.join(run).join(producer);
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join("000001.seg.gz");
    fs::write(&path, b"segment").unwrap();
    fs::write(dir.join("upload.credential"), "http://127.0.0.1:9\nsaved-token").unwrap();
    super::super::retain::set_age(&path, age).unwrap();
    super::super::retain::set_age(&dir.join("upload.credential"), age).unwrap();
    path
}

#[test]
fn client_path_is_run_producer() {
    let slot = identity::for_role("client").unwrap();
    assert_eq!(identity::producer_dir(Path::new("spool"), &slot, "run", "7"), Path::new("spool").join("run").join("7"));
}

#[test]
fn host_path_is_server_slot_launch_run_producer() {
    let slot = Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch".into() };
    assert_eq!(identity::producer_dir(Path::new("spool"), &slot, "run", "7"), Path::new("spool").join("srv").join("dedi").join("launch").join("run").join("7"));
}

#[test]
fn uploader_deletes_old_and_uploads_young_with_saved_token() {
    let _runtime = super::super::runtime_lock();
    let root = temp("upload");
    let old = file(&root, "old", "1", Duration::from_secs(30 * 86400 + 60));
    let young = file(&root, "young", "2", Duration::from_secs(29 * 86400));
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    fs::write(young.with_file_name("upload.credential"), format!("http://127.0.0.1:{port}\nsaved-token")).unwrap();
    let handle = std::thread::spawn(move || {
        let mut request = server.recv_timeout(Duration::from_secs(3)).unwrap().unwrap();
        let auth = request.headers().iter().find(|h| h.field.equiv("Authorization")).unwrap().value.as_str().to_owned();
        let sha = request.headers().iter().find(|h| h.field.equiv("X-Uksf-Sha256")).unwrap().value.as_str().to_owned();
        let mut body = Vec::new();
        request.as_reader().read_to_end(&mut body).unwrap();
        let reply = format!(r#"{{"status":"committed","sha256":"{sha}","run":"young","producer":2,"segNo":1}}"#);
        request.respond(tiny_http::Response::from_string(reply)).unwrap();
        (auth, body)
    });
    let slot = identity::for_role("client").unwrap();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot);
    uploader.configure("client", "http://127.0.0.1:9");
    super::super::retain::sweep(&root);
    uploader.tick(Instant::now());
    let (auth, body) = handle.join().unwrap();
    super::super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |_| {
        young.exists().then(|| format!("young segment {} was not delivered", young.display()))
    });
    assert_eq!(auth, "Bearer saved-token");
    assert_eq!(body, b"segment");
    assert!(!old.exists());
    assert!(root.join("old").is_dir());
    assert!(!young.exists());
}

#[test]
fn current_client_producer_is_not_expired() {
    let _runtime = super::super::runtime_lock();
    let root = temp("current");
    let slot = identity::for_role("client").unwrap();
    let dir = identity::producer_dir(&root, &slot, "current", "3");
    fs::create_dir_all(&dir).unwrap();
    let current = dir.join("000001.seg.gz");
    fs::write(&current, b"segment").unwrap();
    super::super::retain::set_age(&current, Duration::from_secs(31 * 86400)).unwrap();
    let expired = file(&root, "expired", "4", Duration::from_secs(31 * 86400));
    let _active = super::super::owner::Active::hold(&dir);
    super::super::retain::sweep(&root);
    assert!(current.exists());
    assert!(!expired.exists());
}

#[test]
fn client_start_removes_expired_producers_before_recovery() {
    let root = temp("start");
    let old = file(&root, "old", "1", Duration::from_secs(31 * 86400));
    let slot = identity::for_role("client").unwrap();
    let session = super::super::spool::Session::open(&root, &slot, "new", "2", "client", super::super::spool::Limits::for_role("client")).unwrap();
    assert!(!old.exists());
    assert!(root.join("old").is_dir());
    session.seal().unwrap();
}

#[test]
fn client_segment_scan_reads_the_direct_producer_directory() {
    let root = temp("segment-scan");
    let dir = root.join("run").join("7");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("000004.seg.gz"), b"old").unwrap();
    assert_eq!(super::super::segno::allocate(&root, None, "run", "7").unwrap(), 5);
}

#[cfg(windows)]
fn locked_expired_file(root: &Path) -> (PathBuf, fs::File) {
    use std::os::windows::fs::OpenOptionsExt;
    let path = file(root, "bad", "1", Duration::from_secs(31 * 86400));
    let lock = fs::OpenOptions::new().read(true).share_mode(0).open(&path).unwrap();
    (path, lock)
}

#[cfg(windows)]
#[test]
fn client_open_survives_locked_expired_folder_and_removes_another() {
    let root = temp("locked-open");
    let (bad, _lock) = locked_expired_file(&root);
    let good = file(&root, "good", "2", Duration::from_secs(31 * 86400));
    let slot = identity::for_role("client").unwrap();
    let session = super::super::spool::Session::open(&root, &slot, "new", "3", "client", super::super::spool::Limits::for_role("client")).unwrap();
    assert!(bad.exists());
    assert!(!good.exists());
    session.seal().unwrap();
}

#[cfg(windows)]
#[test]
fn a_sweep_continues_past_locked_expired_folder() {
    let _runtime = super::super::runtime_lock();
    let root = temp("locked-uploader");
    let (bad, _lock) = locked_expired_file(&root);
    let good = file(&root, "good", "2", Duration::from_secs(31 * 86400));
    super::super::retain::sweep(&root);
    assert!(bad.exists());
    assert!(!good.exists());
}

#[test]
fn client_open_leaves_host_open_segment_untouched() {
    let root = temp("host-open");
    let host = root.join("srv/dedi/launch/run/1/000001.open");
    fs::create_dir_all(host.parent().unwrap()).unwrap();
    fs::write(&host, b"live\n").unwrap();
    let slot = identity::for_role("client").unwrap();
    let session = super::super::spool::Session::open(&root, &slot, "client-run", "2", "client", super::super::spool::Limits::for_role("client")).unwrap();
    assert_eq!(fs::read(host).unwrap(), b"live\n");
    session.seal().unwrap();
}
