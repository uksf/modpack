use std::fs;
use std::time::{Duration, SystemTime};

use super::{remove_expired, set_age};

thread_local! {
    static DELETE_DURING_SCAN: std::cell::RefCell<Option<std::path::PathBuf>> = const { std::cell::RefCell::new(None) };
}

pub(super) fn delete_during_scan(path: &std::path::Path) {
    DELETE_DURING_SCAN.with(|target| {
        if target.borrow().as_deref() == Some(path) {
            fs::remove_file(path).unwrap();
            target.replace(None);
        }
    });
}

type WalkPause = (std::path::PathBuf, std::sync::mpsc::Sender<()>, std::sync::mpsc::Receiver<()>);

static PAUSE_WALK: std::sync::Mutex<Option<WalkPause>> = std::sync::Mutex::new(None);

pub(super) fn walking(dir: &std::path::Path) {
    let mut pause = PAUSE_WALK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if pause.as_ref().is_some_and(|(target, _, _)| target == dir) {
        let (_, reached, release) = pause.take().unwrap();
        drop(pause);
        reached.send(()).unwrap();
        release.recv_timeout(Duration::from_secs(10)).unwrap();
    }
}

fn client_uploader(root: &std::path::Path) -> super::super::uploader::Uploader {
    let mut uploader = super::super::uploader::Uploader::new(root.to_path_buf()).gated();
    uploader.place(root, &super::super::identity::for_role("client").unwrap());
    uploader.configure("client", "http://127.0.0.1:9");
    uploader
}

fn aged_producer(root: &std::path::Path, run: &str) -> std::path::PathBuf {
    let dir = root.join(run).join("1");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("old.seg.gz"), b"old").unwrap();
    set_age(&dir.join("old.seg.gz"), Duration::from_secs(4 * 86400)).unwrap();
    dir
}

#[test]
fn a_wake_within_a_minute_of_the_last_sweep_leaves_expired_folders() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-cadence");
    let mut uploader = client_uploader(&root);
    let start = std::time::Instant::now();
    uploader.tick(start);
    let expired = aged_producer(&root, "old");
    uploader.tick(start + Duration::from_secs(59));
    let after_early_wake = expired.exists();
    uploader.tick(start + Duration::from_secs(60));
    assert!(after_early_wake, "a wake 59 s after the last sweep removed an expired folder");
    assert!(!expired.exists(), "the sweep a minute later left the expired folder");
}

#[test]
fn a_seal_publishes_while_a_sweep_is_walking() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-walk");
    let walked = root.join("live").join("1");
    fs::create_dir_all(&walked).unwrap();
    let (reached_tx, reached) = std::sync::mpsc::channel();
    let (release, release_rx) = std::sync::mpsc::channel();
    *PAUSE_WALK.lock().unwrap() = Some((walked, reached_tx, release_rx));
    let mut uploader = client_uploader(&root);
    let sweep = std::thread::spawn(move || {
        uploader.tick(std::time::Instant::now());
    });
    reached.recv_timeout(Duration::from_secs(5)).expect("the sweep never reached the paused folder");
    let (published_tx, published) = std::sync::mpsc::channel();
    std::thread::spawn(move || super::super::owner::publication(|| published_tx.send("published").unwrap()));
    let outcome = published.recv_timeout(Duration::from_secs(2));
    release.send(()).unwrap();
    sweep.join().unwrap();
    assert_eq!(outcome, Ok("published"), "publication waited for the retention walk");
}

fn open_client(root: &std::path::Path) {
    let slot = super::super::identity::for_role("client").unwrap();
    super::super::spool::Session::open(root, &slot, "current", "9", "client", super::super::spool::Limits::for_role("client")).unwrap();
}

#[test]
fn client_open_survives_unreadable_host_folder() {
    let root = crate::test_dir::TestDir::new("uksf-retain-host");
    let host = root.join("srv/dedi");
    fs::create_dir_all(&host).unwrap();
    super::super::layout::faults::deny(&root.join("srv"));
    open_client(&root);
    super::super::layout::faults::allow(&root.join("srv"));
    assert!(host.is_dir());
    assert!(root.join("current/9").is_dir());
}

#[test]
fn client_open_survives_run_removed_during_scan() {
    let root = crate::test_dir::TestDir::new("uksf-retain-race-run");
    let run = root.join("old");
    fs::create_dir_all(run.join("1")).unwrap();
    super::super::layout::faults::vanish(&run);
    open_client(&root);
    assert!(!run.exists());
    assert!(root.join("current/9").is_dir());
}

#[cfg(windows)]
#[test]
fn client_open_survives_locked_old_open() {
    use std::os::windows::fs::OpenOptionsExt;
    let root = crate::test_dir::TestDir::new("uksf-retain-locked");
    let old = root.join("old/1/000001.open");
    fs::create_dir_all(old.parent().unwrap()).unwrap();
    fs::write(&old, b"old\n").unwrap();
    let _lock = fs::OpenOptions::new().read(true).share_mode(0).open(&old).unwrap();
    open_client(&root);
    assert!(old.exists());
    assert!(root.join("current/9").is_dir());
}

#[test]
fn newest_file_controls_expiration_of_the_whole_producer() {
    let root = crate::test_dir::TestDir::new("uksf-retain-newest");
    let dir = root.join("run").join("1");
    fs::create_dir_all(&dir).unwrap();
    let old = dir.join("000001.seg.gz");
    let token = dir.join("upload.token");
    fs::write(&old, b"old").unwrap();
    fs::write(&token, b"new").unwrap();
    set_age(&old, Duration::from_secs(4 * 86400)).unwrap();
    remove_expired(&root, None, SystemTime::now()).unwrap();
    assert!(old.exists());
    set_age(&token, Duration::from_secs(3 * 86400 + 1)).unwrap();
    remove_expired(&root, None, SystemTime::now()).unwrap();
    assert!(!dir.exists());
    assert!(!root.join("run").exists());
}

#[test]
fn disappearing_file_does_not_abort_cleanup() {
    let root = crate::test_dir::TestDir::new("uksf-retain-race");
    let dir = root.join("run/1");
    fs::create_dir_all(&dir).unwrap();
    let vanished = dir.join("vanished.seg.gz");
    let old = dir.join("old.seg.gz");
    fs::write(&vanished, b"gone").unwrap();
    fs::write(&old, b"old").unwrap();
    set_age(&old, Duration::from_secs(4 * 86400)).unwrap();
    DELETE_DURING_SCAN.with(|target| target.replace(Some(vanished)));
    remove_expired(&root, None, SystemTime::now()).unwrap();
    assert!(!dir.exists());
}

#[test]
fn trees_outside_the_client_layout_are_left_alone() {
    let root = crate::test_dir::TestDir::new("uksf-retain-internal");
    for name in ["v3/run1/1", "srv/dedi/launch/run1/1"] {
        let dir = root.join(name);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("old.seg.gz");
        fs::write(&file, b"old").unwrap();
        set_age(&file, Duration::from_secs(4 * 86400)).unwrap();
    }
    let expired = root.join("run/1/old.seg.gz");
    fs::create_dir_all(expired.parent().unwrap()).unwrap();
    fs::write(&expired, b"old").unwrap();
    set_age(&expired, Duration::from_secs(4 * 86400)).unwrap();
    remove_expired(&root, None, SystemTime::now()).unwrap();
    assert!(!expired.exists());
    assert!(root.join("v3/run1/1/old.seg.gz").exists());
    assert!(root.join("srv/dedi/launch/run1/1/old.seg.gz").exists());
}

#[test]
fn expired_empty_producer_is_removed() {
    let root = crate::test_dir::TestDir::new("uksf-retain-empty");
    let dir = root.join("run/1");
    fs::create_dir_all(&dir).unwrap();
    let now = SystemTime::now() + Duration::from_secs(4 * 86400);
    remove_expired(&root, None, now).unwrap();
    assert!(!dir.exists());
    assert!(!root.join("run").exists());
}
