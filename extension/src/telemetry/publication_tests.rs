use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use super::disk;
use super::identity::{self, Slot};
use super::owner;
use super::queue;
use super::segno::Numbering;
use super::receipt_server::{receipt, ReceiptServer};
use super::uploader::Uploader;

const FIRST: &[u8] = b"H\trun1\t7\tserver\t2\t10\t0\t0\nR\t0\tfirst\n";
const OTHER: &[u8] = b"H\trun1\t7\tserver\t2\t10\t0\t0\nR\t0\tother\n";

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-publication-{name}"))
}

fn slot() -> Slot {
    Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() }
}

fn numbering(root: &Path) -> Numbering {
    Numbering { slot_dir: identity::slot_dir(root, &slot()), launch: Some("launch-a".into()) }
}

fn published(root: &Path) -> (PathBuf, Vec<u8>) {
    let dir = identity::producer_dir(root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    let open = dir.join("000002.open");
    fs::write(&open, FIRST).unwrap();
    let sealed = disk::seal_open(&open, &numbering(root)).unwrap();
    let bytes = fs::read(&sealed.path).unwrap();
    (sealed.path, bytes)
}

fn eligible(root: &Path) -> Vec<String> {
    let launch = identity::launch_dir(root, &slot());
    queue::list_jobs(&launch).unwrap().into_iter().map(|job| job.path.file_name().unwrap().to_string_lossy().into_owned()).collect()
}

fn recover(root: &Path) {
    disk::seal_leftovers(&identity::producer_dir(root, &slot(), "run1", "7"), &numbering(root)).unwrap();
}

fn serve_once(during: impl FnOnce() + Send + 'static) -> ReceiptServer {
    let mut during = Some(during);
    ReceiptServer::start(move |index, hit| {
        if index > 0 {
            return (500, String::new());
        }
        if let Some(action) = during.take() {
            action();
        }
        (200, receipt(&hit.url, &hit.sha))
    })
}

fn uploader(root: &Path, port: u16) -> Uploader {
    let mut uploader = Uploader::new(root.to_path_buf()).gated();
    uploader.place(root, &slot());
    uploader.configure("server", &format!("http://127.0.0.1:{port}"));
    uploader
}

#[test]
fn an_identical_or_prefix_source_is_dropped_and_the_published_bytes_stay() {
    for (name, source) in [("same", FIRST), ("prefix", &FIRST[..FIRST.len() - 6])] {
        let root = temp(name);
        let (path, bytes) = published(&root);
        let open = path.with_file_name("000002.open");
        fs::write(&open, source).unwrap();
        recover(&root);
        assert!(!open.exists(), "{name}: source survived");
        assert_eq!(fs::read(&path).unwrap(), bytes, "{name}: published bytes changed");
        assert_eq!(eligible(&root), ["000002.seg.gz"], "{name}");
    }
}

#[test]
fn a_differing_source_is_published_under_the_next_free_number() {
    let root = temp("differ");
    let (path, bytes) = published(&root);
    let open = path.with_file_name("000002.open");
    fs::write(&open, OTHER).unwrap();
    recover(&root);
    assert!(!open.exists());
    assert_eq!(fs::read(&path).unwrap(), bytes, "recovery replaced a published segment");
    let moved = disk::gunzip(&fs::read(path.with_file_name("000003.seg.gz")).unwrap()).unwrap();
    assert_eq!(moved, b"H\trun1\t7\tserver\t3\t10\t0\t0\nR\t0\tother\n");
    assert_eq!(eligible(&root), ["000002.seg.gz", "000003.seg.gz"]);
}

#[test]
fn an_upload_paused_across_a_recovery_collision_deletes_only_its_own_bytes() {
    let _runtime = super::runtime_lock();
    let root = temp("paused");
    let (path, bytes) = published(&root);
    let collide = root.clone();
    let server = serve_once(move || {
        owner::stop_uploads();
        fs::write(identity::producer_dir(&collide, &slot(), "run1", "7").join("000002.open"), OTHER).unwrap();
        recover(&collide);
    });
    let runtime = u64::MAX - 90;
    super::delivery::bind_runtime(runtime, "run1", "7");
    super::delivery::expect(runtime, super::delivery::SealId { run: "run1".into(), producer: "7".into(), seg_no: 2, sha: super::format::hex(&super::format::sha256(&bytes)) });
    let mut uploader = uploader(&root, server.port);
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |_| {
        super::delivery::receipt_for(runtime).is_empty().then(|| format!("original upload of {} was not acknowledged while recovery held uploads", path.display()))
    });
    assert_eq!(fs::read(&path).unwrap(), bytes, "the upload deleted while recovery owned the slot");
    owner::resume_uploads();
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |_| {
        (path.exists() || server.count() != 2).then(|| format!("recovered segment {} was not cleaned up and its renumbered source sent: count={}", path.display(), server.count()))
    });
    let retried = server.count() - 1;
    assert!(!path.exists(), "the acknowledged bytes were not cleaned up");
    assert!(path.with_file_name("000003.seg.gz").exists(), "the colliding source was lost");
    assert_eq!(retried, 1, "only the renumbered segment may be sent again");
}

#[test]
fn an_upload_keeps_a_file_whose_bytes_changed_after_it_was_read() {
    let root = temp("changed");
    let (path, original) = published(&root);
    let swap = path.clone();
    let server = serve_once(move || fs::write(&swap, b"replacement").unwrap());
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot());
    uploader.configure("server", &server.base());
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |_| {
        (server.count() != 2).then(|| format!("replaced segment {} was not acknowledged and sent again: count={}", path.display(), server.count()))
    });
    let bodies: Vec<Vec<u8>> = server.hits().into_iter().map(|hit| hit.body).collect();
    assert_eq!(bodies, [original, b"replacement".to_vec()], "the replacement was not kept as its own upload");
    assert_eq!(fs::read(&path).unwrap(), b"replacement");
}

#[test]
fn a_live_seal_names_the_segment_only_after_the_barrier() {
    let _runtime = super::runtime_lock();
    let root = temp("barrier");
    let dir = identity::producer_dir(&root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    let open = dir.join("000002.open");
    fs::write(&open, FIRST).unwrap();
    let (held_tx, held_rx) = mpsc::channel();
    let (release_tx, release_rx) = mpsc::channel::<()>();
    let holder = std::thread::spawn(move || {
        owner::publication(|| {
            held_tx.send(()).unwrap();
            let _ = release_rx.recv();
        })
    });
    held_rx.recv().unwrap();
    let (reached_tx, reached) = mpsc::channel();
    owner::report_publication_wait("barrier-sealer", reached_tx);
    let sealing_root = root.clone();
    let sealing = std::thread::Builder::new()
        .name("barrier-sealer".to_string())
        .spawn(move || disk::seal_open(&identity::producer_dir(&sealing_root, &slot(), "run1", "7").join("000002.open"), &numbering(&sealing_root)).map(|sealed| sealed.path))
        .unwrap();
    reached.recv_timeout(Duration::from_secs(5)).expect("the sealer never reached the publication barrier");
    assert!(eligible(&root).is_empty(), "the final name appeared before the barrier");
    assert!(open.exists());
    release_tx.send(()).unwrap();
    holder.join().unwrap();
    sealing.join().unwrap().unwrap();
    assert_eq!(eligible(&root), ["000002.seg.gz"]);
    assert!(!open.exists());
}

#[test]
fn a_failed_barrier_keeps_the_source_and_publishes_nothing() {
    let root = temp("barrier-fault");
    let dir = identity::producer_dir(&root, &slot(), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    let open = dir.join("000002.open");
    fs::write(&open, FIRST).unwrap();
    fs::write(dir.join("publish-fault"), b"").unwrap();
    assert!(disk::seal_open(&open, &numbering(&root)).is_err());
    assert_eq!(fs::read(&open).unwrap(), FIRST);
    assert!(eligible(&root).is_empty());
    assert!(!dir.join("000002.seg.gz.tmp").exists());
}
