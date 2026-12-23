use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::super::identity::{self, Slot};
use super::super::receipt_server::{receipt, DroppingServer, Hit, ReceiptServer};
use super::super::uploader::Uploader;
use crate::test_log;

type Answer = fn(&Hit) -> (u16, String);

const PAST_EVERY_HOLD: Duration = Duration::from_secs(61);

struct Stage {
    _root: crate::test_dir::TestDir,
    spool: PathBuf,
    dir: PathBuf,
    segment: PathBuf,
    clock: Arc<Mutex<Instant>>,
    uploader: Uploader,
}

fn stage(name: &str, role: &str, base: &str) -> Stage {
    test_log::install();
    let root = crate::test_dir::TestDir::new(&format!("uksf-upload-log-{name}"));
    let slot = Slot { server: "srv".into(), slot: if role == "client" { "client" } else { "dedi" }.into(), launch: "launch-a".into() };
    let spool = root.join("spool");
    let dir = identity::producer_dir(&spool, &slot, "run1", "7");
    let dir = if role == "client" { spool.join("run1").join("7") } else { dir };
    fs::create_dir_all(&dir).unwrap();
    let segment = dir.join("000001.seg.gz");
    fs::write(&segment, b"segment").unwrap();
    let clock = Arc::new(Mutex::new(Instant::now()));
    let read = Arc::clone(&clock);
    let mut uploader = Uploader::new(spool.clone()).with_clock(move || *read.lock().unwrap());
    uploader.place(&spool, &slot);
    uploader.configure(role, base);
    Stage { _root: root, spool, dir, segment, clock, uploader }
}

impl Stage {
    fn retry_until(&mut self, what: &str, mut done: impl FnMut() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(10);
        while !done() {
            assert!(Instant::now() < deadline, "{what} did not happen for {}", self.segment.display());
            let now = {
                let mut clock = self.clock.lock().unwrap();
                *clock += PAST_EVERY_HOLD;
                *clock
            };
            self.uploader.tick(now);
            std::thread::sleep(Duration::from_millis(2));
        }
    }

    fn uploaded(&mut self) {
        let segment = self.segment.clone();
        self.retry_until("the upload", || !segment.exists());
    }
}

fn warned(subject: &str) -> Vec<String> {
    test_log::lines(&["WARN telemetry upload", subject])
}

fn recovered(subject: &str) -> usize {
    test_log::lines(&["INFO telemetry upload works again", subject]).len()
}

fn shown(path: &Path) -> String {
    path.display().to_string()
}

fn a_reply_is_logged_once(name: &str, replies: &'static [Answer], reasons: &[&str], by_folder: bool) {
    let server = ReceiptServer::start(move |index, hit| replies.get(index).map_or_else(|| (200, receipt(&hit.url, &hit.sha)), |reply| reply(hit)));
    let mut stage = stage(name, "server", &server.base());
    stage.uploaded();
    let subject = if by_folder { shown(&stage.dir) } else { shown(&stage.segment) };
    let warned = warned(&subject);
    assert_eq!(server.count(), replies.len() + 1, "{name}: attempts");
    assert_eq!(warned.len(), reasons.len(), "{name}: {warned:?}");
    for (line, reason) in warned.iter().zip(reasons) {
        assert!(line.ends_with(&format!("{subject}: {reason}")), "{name}: {line} does not name {reason}");
    }
    assert_eq!(recovered(&subject), 1, "{name}: recovery lines for {subject}");
}

#[test]
fn a_repeated_http_status_is_logged_once_and_a_new_one_again() {
    a_reply_is_logged_once("status", &[|_| (500, String::new()), |_| (500, String::new()), |_| (503, String::new())], &["http 500", "http 503"], false);
}

#[test]
fn a_repeated_conflict_is_logged_once() {
    a_reply_is_logged_once("conflict", &[|_| (409, String::new()), |_| (409, String::new())], &["http 409"], false);
}

#[test]
fn a_repeated_receipt_mismatch_is_logged_once() {
    a_reply_is_logged_once("mismatch", &[|hit| (200, receipt(&hit.url, "00")), |hit| (200, receipt(&hit.url, "00"))], &["receipt mismatch"], false);
}

#[test]
fn a_repeated_rejection_is_logged_once_for_its_folder() {
    a_reply_is_logged_once("rejected", &[|_| (401, String::new()), |_| (401, String::new()), |_| (403, String::new())], &["http 401", "http 403"], true);
}

#[test]
fn a_repeated_transport_failure_is_logged_once() {
    let server = DroppingServer::start(3);
    let mut stage = stage("transport", "server", &server.base());
    stage.uploaded();
    let subject = server.base();
    let warned = warned(&subject);
    assert_eq!(warned.len(), 1, "{warned:?}");
    assert!(warned[0].contains("Network Error"), "{warned:?}");
    assert_eq!(recovered(&subject), 1);
}

#[test]
fn a_missing_token_is_logged_once_for_its_folder_and_no_token_is_logged() {
    let server = ReceiptServer::start(|index, hit| if index == 0 { (500, String::new()) } else { (200, receipt(&hit.url, &hit.sha)) });
    let mut stage = stage("token", "client", "http://127.0.0.1:9");
    let folder = format!("{}: ", stage.dir.display());
    let mut scans = 0;
    stage.retry_until("three scans", || {
        scans += 1;
        scans > 3
    });
    assert_eq!(warned(&folder).len(), 1, "{:?}", warned(&folder));
    assert!(warned(&folder)[0].ends_with(": missing producer token"), "{:?}", warned(&folder));
    fs::write(stage.dir.join("upload.credential"), format!("{}\nsecret-upload-token", server.base())).unwrap();
    stage.uploaded();
    assert_eq!(server.hits()[0].auth, "Bearer secret-upload-token");
    assert_eq!(test_log::lines(&["INFO telemetry upload works again", &shown(&stage.dir)]).len(), 2, "folder and file recovery");
    assert_eq!(test_log::lines(&["secret-upload-token"]), Vec::<String>::new());
}

#[test]
fn an_unreadable_file_is_logged_once() {
    let server = ReceiptServer::committed();
    let mut stage = stage("read", "server", &server.base());
    fs::remove_file(&stage.segment).unwrap();
    fs::create_dir(&stage.segment).unwrap();
    let mut scans = 0;
    stage.retry_until("three scans", || {
        scans += 1;
        scans > 3
    });
    fs::remove_dir(&stage.segment).unwrap();
    fs::write(&stage.segment, b"segment").unwrap();
    stage.uploaded();
    let subject = shown(&stage.segment);
    let warned = warned(&subject);
    assert_eq!(warned.len(), 1, "{warned:?}");
    assert!(warned[0].contains(": read failed: "), "{warned:?}");
    assert_eq!(recovered(&subject), 1);
}

#[test]
fn a_failed_listing_is_logged_once() {
    let server = ReceiptServer::committed();
    let mut stage = stage("listing", "server", &server.base());
    let slot_dir = stage.spool.join("srv").join("dedi");
    let hidden = stage.spool.join("srv").join("hidden");
    fs::rename(&slot_dir, &hidden).unwrap();
    fs::write(&slot_dir, b"not a directory").unwrap();
    let mut scans = 0;
    stage.retry_until("three scans", || {
        scans += 1;
        scans > 3
    });
    let subject = shown(&slot_dir);
    let warned = warned(&subject);
    assert_eq!(warned.len(), 1, "{warned:?}");
    assert!(warned[0].contains("slot path is not a directory"), "{warned:?}");
    assert_eq!(recovered(&subject), 0);
    fs::remove_file(&slot_dir).unwrap();
    fs::rename(&hidden, &slot_dir).unwrap();
    stage.uploaded();
    assert_eq!(recovered(&subject), 1);
}
