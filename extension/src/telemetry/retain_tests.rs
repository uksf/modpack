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

static PAUSE_WALK: std::sync::Mutex<Option<Pause>> = std::sync::Mutex::new(None);

pub(super) fn walking(dir: &std::path::Path) {
    let mut pause = PAUSE_WALK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if pause.as_ref().is_some_and(|(target, _, _)| target == dir) {
        let (_, reached, release) = pause.take().unwrap();
        drop(pause);
        reached.send(()).unwrap();
        release.recv_timeout(Duration::from_secs(10)).unwrap();
    }
}

type Pause = (std::path::PathBuf, std::sync::mpsc::Sender<()>, std::sync::mpsc::Receiver<()>);

static PAUSE_SELECTED: std::sync::Mutex<Option<Pause>> = std::sync::Mutex::new(None);

pub(super) fn selected(root: &std::path::Path) {
    let mut pause = PAUSE_SELECTED.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if pause.as_ref().is_some_and(|(target, _, _)| target == root) {
        let (_, reached, release) = pause.take().unwrap();
        drop(pause);
        reached.send(()).unwrap();
        release.recv_timeout(Duration::from_secs(10)).unwrap();
    }
}

pub(super) struct PurgePause {
    pub target: std::path::PathBuf,
    pub reached: std::sync::mpsc::Sender<String>,
    pub release: std::sync::mpsc::Receiver<()>,
    pub purged: std::sync::mpsc::Sender<()>,
}

pub(super) static PAUSE_PURGE: std::sync::Mutex<Option<PurgePause>> = std::sync::Mutex::new(None);

pub(super) struct Purged(Option<std::sync::mpsc::Sender<()>>);

impl Drop for Purged {
    fn drop(&mut self) {
        let _ = self.0.take().map(|purged| purged.send(()));
    }
}

pub(super) fn purging(dir: &std::path::Path) -> Purged {
    let mut pause = PAUSE_PURGE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if !pause.as_ref().is_some_and(|held| held.target == dir) {
        return Purged(None);
    }
    let held = pause.take().unwrap();
    drop(pause);
    let _ = held.reached.send(std::thread::current().name().unwrap_or("").to_string());
    let _ = held.release.recv_timeout(Duration::from_secs(20));
    Purged(Some(held.purged))
}

pub(super) fn aged_producer(root: &std::path::Path, run: &str) -> std::path::PathBuf {
    let dir = root.join(run).join("1");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("old.seg.gz"), b"old").unwrap();
    set_age(&dir.join("old.seg.gz"), Duration::from_secs(31 * 86400)).unwrap();
    dir
}

fn paused_sweep(slot: &'static std::sync::Mutex<Option<Pause>>, target: &std::path::Path, root: &std::path::Path) -> (std::thread::JoinHandle<()>, std::sync::mpsc::Sender<()>) {
    let (reached_tx, reached) = std::sync::mpsc::channel();
    let (release, release_rx) = std::sync::mpsc::channel();
    *slot.lock().unwrap() = Some((target.to_path_buf(), reached_tx, release_rx));
    let swept = root.to_path_buf();
    let sweep = std::thread::spawn(move || super::sweep(&swept));
    reached.recv_timeout(Duration::from_secs(5)).expect("the sweep never paused");
    (sweep, release)
}

#[test]
fn data_published_after_selection_survives_the_sweep() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-selected");
    let (sealed, credentialed, unchanged) = (aged_producer(&root, "sealed"), aged_producer(&root, "credentialed"), aged_producer(&root, "unchanged"));
    let (sweep, release) = paused_sweep(&PAUSE_SELECTED, &root, &root);
    let writer = super::super::owner::Active::hold(&sealed);
    super::super::owner::publication(|| fs::write(sealed.join("000002.seg.gz"), b"fresh segment")).unwrap();
    drop(writer);
    super::super::credential::publish(&credentialed, "http://127.0.0.1:1", "late").unwrap();
    release.send(()).unwrap();
    sweep.join().unwrap();
    assert_eq!(fs::read(sealed.join("000002.seg.gz")).ok().as_deref(), Some(b"fresh segment".as_slice()), "a segment published after selection was removed");
    assert_eq!(fs::read(credentialed.join("old.seg.gz")).ok().as_deref(), Some(b"old".as_slice()), "a folder credentialed after selection was removed");
    assert!(!unchanged.exists(), "the unchanged expired folder was kept");
}

#[test]
fn a_seal_publishes_while_a_sweep_is_walking() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-walk");
    let walked = root.join("live").join("1");
    fs::create_dir_all(&walked).unwrap();
    let (sweep, release) = paused_sweep(&PAUSE_WALK, &walked, &root);
    let (published_tx, published) = std::sync::mpsc::channel();
    std::thread::spawn(move || super::super::owner::publication(|| published_tx.send("published").unwrap()));
    let outcome = published.recv_timeout(Duration::from_secs(2));
    release.send(()).unwrap();
    sweep.join().unwrap();
    assert_eq!(outcome, Ok("published"), "publication waited for the retention walk");
}

#[test]
fn an_upload_is_receipted_while_a_sweep_is_walking() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-upload");
    let walked = root.join("walked").join("1");
    fs::create_dir_all(&walked).unwrap();
    let dir = super::super::identity::producer_dir(&root, &super::super::identity::for_role("client").unwrap(), "live", "1");
    fs::create_dir_all(&dir).unwrap();
    let server = super::super::receipt_server::ReceiptServer::committed();
    fs::write(dir.join("upload.credential"), format!("{}\nsecret", server.base())).unwrap();
    let (sweep, release) = paused_sweep(&PAUSE_WALK, &walked, &root);
    fs::write(dir.join("000001.seg.gz"), b"sealed while walking").unwrap();
    let mut uploader = super::super::uploader::Uploader::new(root.to_path_buf()).gated();
    uploader.place(&root, &super::super::identity::for_role("client").unwrap());
    uploader.configure("client", "http://127.0.0.1:9");
    let segment = dir.join("000001.seg.gz");
    let (receipted_tx, receipted) = std::sync::mpsc::channel();
    let ticking = std::thread::spawn(move || {
        super::super::upload::drain_fixture::until_settled(&mut uploader, std::time::Instant::now(), Duration::from_secs(5), |_| {
            segment.exists().then(|| format!("upload of {} while retention walked was not acknowledged", segment.display()))
        });
        let _ = receipted_tx.send("receipted");
    });
    let outcome = receipted.recv_timeout(Duration::from_secs(5));
    release.send(()).unwrap();
    sweep.join().unwrap();
    ticking.join().unwrap();
    assert_eq!(outcome, Ok("receipted"), "the upload waited for the retention walk");
    let hits = server.hits();
    assert_eq!((hits.len(), hits[0].body.as_slice()), (1, b"sealed while walking".as_slice()));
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
    let token = dir.join("upload.credential");
    fs::write(&old, b"old").unwrap();
    fs::write(&token, b"new").unwrap();
    set_age(&old, Duration::from_secs(31 * 86400)).unwrap();
    remove_expired(&root, None, SystemTime::now()).unwrap();
    assert!(old.exists());
    set_age(&token, Duration::from_secs(30 * 86400 + 1)).unwrap();
    remove_expired(&root, None, SystemTime::now()).unwrap();
    assert!(!dir.exists());
    assert!(root.join("run").is_dir());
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
    set_age(&old, Duration::from_secs(31 * 86400)).unwrap();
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
        set_age(&file, Duration::from_secs(31 * 86400)).unwrap();
    }
    let expired = root.join("run/1/old.seg.gz");
    fs::create_dir_all(expired.parent().unwrap()).unwrap();
    fs::write(&expired, b"old").unwrap();
    set_age(&expired, Duration::from_secs(31 * 86400)).unwrap();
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
    let now = SystemTime::now() + Duration::from_secs(31 * 86400);
    remove_expired(&root, None, now).unwrap();
    assert!(!dir.exists());
    assert!(root.join("run").is_dir());
}
