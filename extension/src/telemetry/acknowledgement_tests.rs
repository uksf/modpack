use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use super::delivery::{self, SealId};
use super::identity::{self, Slot};
use super::uploader::Uploader;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-ack-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() }
}

fn plant(root: &Path, producer: &str, seg_no: u32, bytes: &[u8], age: Duration) -> PathBuf {
    let dir = identity::producer_dir(root, &slot(), "run1", producer);
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join(format!("{seg_no:06}.seg.gz"));
    fs::write(&path, bytes).unwrap();
    fs::File::options().write(true).open(&path).unwrap().set_modified(SystemTime::now() - age).unwrap();
    path
}

fn sha(bytes: &[u8]) -> String {
    super::format::hex(&super::format::sha256(bytes))
}

fn serve(status: &'static str) -> (u16, Arc<Mutex<Vec<String>>>, Arc<AtomicUsize>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let urls = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&urls);
    let alive = Arc::new(AtomicUsize::new(1));
    let running = Arc::clone(&alive);
    std::thread::spawn(move || {
        while running.load(Ordering::Relaxed) == 1 {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(100)) else { continue };
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            let url = request.url().to_string();
            let sha = request.headers().iter().find(|item| item.field.equiv("X-Uksf-Sha256")).map(|item| item.value.as_str().to_string()).unwrap();
            let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
            let body = format!(r#"{{"status":"{status}","sha256":"{sha}","run":"{}","producer":{},"segNo":{}}}"#, parts[2], parts[4], parts[6]);
            seen.lock().unwrap().push(url);
            request.respond(tiny_http::Response::from_string(body)).unwrap();
        }
    });
    (port, urls, alive)
}

fn uploader(root: &Path, port: u16) -> Uploader {
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(root, &slot());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"));
    uploader
}

fn until_tick(uploader: &mut Uploader, within: Duration, mut done: impl FnMut(&Uploader) -> Result<(), String>) {
    let deadline = Instant::now() + within;
    loop {
        match done(uploader) {
            Ok(()) => return,
            Err(missing) if Instant::now() >= deadline => panic!("{missing}"),
            Err(_) => { uploader.tick(Instant::now()); }
        }
    }
}

#[cfg(windows)]
fn deny_delete(path: &Path) -> fs::File {
    use std::os::windows::fs::OpenOptionsExt;
    fs::OpenOptions::new().read(true).share_mode(1).open(path).unwrap()
}

#[cfg(unix)]
fn deny_delete(path: &Path) -> PathBuf {
    use std::os::unix::fs::PermissionsExt;
    let dir = path.parent().unwrap().to_path_buf();
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o555)).unwrap();
    dir
}

#[cfg(unix)]
fn allow_delete(dir: PathBuf) {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o755)).unwrap();
}

#[cfg(windows)]
fn allow_delete(file: fs::File) {
    drop(file);
}

#[test]
fn a_matching_receipt_is_acknowledged_when_deletion_fails_and_cleanup_never_resends() {
    let _runtime = super::runtime_lock();
    for status in ["committed", "duplicate"] {
        let root = temp(status);
        let bytes = format!("segment-{status}").into_bytes();
        let path = plant(&root, "7", 1, &bytes, Duration::ZERO);
        let runtime = u64::MAX - 20;
        delivery::bind_runtime(runtime, "run1", "7");
        delivery::expect(runtime, SealId { run: "run1".into(), producer: "7".into(), seg_no: 1, sha: sha(&bytes) });
        let (port, urls, alive) = serve(status);
        let mut uploader = uploader(&root, port);
        let denied = deny_delete(&path);
        until_tick(&mut uploader, Duration::from_secs(10), |uploader| {
            let receipt = delivery::receipt_for(runtime);
            if uploader.acknowledged() == 1 && receipt.contains(status) && uploader.pending == 0 {
                Ok(())
            } else {
                Err(format!("{status}: receipt missing: acknowledged={} pending={} receipt={receipt}", uploader.acknowledged(), uploader.pending))
            }
        });
        assert!(path.exists(), "{status}: deletion was not denied");
        assert_eq!(uploader.acknowledged(), 1, "{status}: a failed unlink hid the receipt");
        assert!(delivery::receipt_for(runtime).contains(status), "{status}: {}", delivery::receipt_for(runtime));
        assert_eq!(uploader.pending, 0, "{status}: the acknowledged file still counts as pending");
        allow_delete(denied);
        until_tick(&mut uploader, Duration::from_secs(10), |_| {
            if path.exists() { Err(format!("{status}: cleanup left {}", path.display())) } else { Ok(()) }
        });
        alive.store(0, Ordering::Relaxed);
        assert_eq!(urls.lock().unwrap().len(), 1, "{status}: cleanup sent the segment again");
    }
}

#[test]
fn the_current_writers_final_segment_jumps_the_backlog() {
    let _runtime = super::runtime_lock();
    let root = temp("final-first");
    for seg_no in 1..=5 {
        plant(&root, "3", seg_no, format!("backlog-{seg_no}").as_bytes(), Duration::from_secs(3600 - u64::from(seg_no)));
    }
    let final_bytes = b"final-segment";
    plant(&root, "7", 4, final_bytes, Duration::ZERO);
    let runtime = u64::MAX - 21;
    delivery::bind_runtime(runtime, "run1", "7");
    delivery::expect(runtime, SealId { run: "run1".into(), producer: "7".into(), seg_no: 4, sha: sha(final_bytes) });
    let (port, urls, alive) = serve("committed");
    let mut uploader = uploader(&root, port);
    let final_url = "/telemetry/runs/run1/producers/7/segments/4";
    until_tick(&mut uploader, Duration::from_secs(10), |uploader| {
        let launched = uploader.launched();
        if launched.first().map(String::as_str) != Some(final_url) {
            return Err(format!("final segment was not dispatched first: {launched:?}"));
        }
        let receipt = delivery::receipt_for(runtime);
        if !receipt.contains(&sha(final_bytes)) {
            return Err(format!("final receipt missing: {receipt}"));
        }
        let seen = urls.lock().unwrap().len();
        if seen < 6 {
            return Err(format!("backlog incomplete: {seen} of 6"));
        }
        Ok(())
    });
    alive.store(0, Ordering::Relaxed);
    assert_eq!(uploader.launched().first().map(String::as_str), Some(final_url));
    assert_eq!(uploader.launched().len(), 6, "{:?}", uploader.launched());
    assert!(delivery::receipt_for(runtime).contains(&sha(final_bytes)));
}
