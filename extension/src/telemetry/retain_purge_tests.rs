use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex};
use std::time::{Duration, Instant};

use super::tests::{aged_producer, PurgePause, PAUSE_PURGE};
use crate::raw::Raw;

const WITHIN: Duration = Duration::from_secs(10);

struct CreationPause {
    path: PathBuf,
    reached: mpsc::Sender<()>,
    release: mpsc::Receiver<()>,
}

static CREATION: Mutex<Option<CreationPause>> = Mutex::new(None);

pub(in crate::telemetry) fn pause_creation(path: &Path) {
    let pause = {
        let mut slot = CREATION.lock().unwrap();
        if slot.as_ref().is_some_and(|pause| pause.path == path) { slot.take() } else { None }
    };
    if let Some(pause) = pause {
        let _ = pause.reached.send(());
        let _ = pause.release.recv_timeout(WITHIN);
    }
}

fn open_during_cleanup(leftover: bool) {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-reopen");
    let run = root.join("same-run");
    fs::create_dir_all(&run).unwrap();
    let (reached_tx, reached) = mpsc::channel();
    let (release, release_rx) = mpsc::channel();
    let (done_tx, done) = mpsc::channel();
    *CREATION.lock().unwrap() = Some(CreationPause { path: run.join("2"), reached: reached_tx, release: release_rx });
    let path = root.to_path_buf();
    let worker = std::thread::spawn(move || {
        let slot = super::super::identity::for_role("client").unwrap();
        let result = super::super::spool::Session::open(&path, &slot, "same-run", "2", "client", super::super::spool::Limits::for_role("client"));
        let _ = done_tx.send(result.map(|_| ()).map_err(|error| error.to_string()));
    });
    let paused = reached.recv_timeout(WITHIN);
    let retired = if leftover { run.join("1.123.removing") } else { run.join("1") };
    fs::create_dir_all(&retired).unwrap();
    let segment = retired.join("000001.seg.gz");
    fs::write(&segment, b"old").unwrap();
    super::set_age(&segment, Duration::from_secs(31 * 86400)).unwrap();
    super::sweep(&root);
    let _ = release.send(());
    let result = done.recv_timeout(WITHIN);
    if result.is_ok() { worker.join().unwrap(); }
    *CREATION.lock().unwrap() = None;
    assert_eq!(paused, Ok(()), "producer creation did not reach the parent boundary");
    assert!(!retired.exists(), "retired producer was not removed: {}", retired.display());
    assert_eq!(result, Ok(Ok(())), "same-run producer could not open after cleanup");
}

#[test]
fn producer_open_survives_fresh_trash_cleanup() {
    open_during_cleanup(false);
}

#[test]
fn producer_open_survives_leftover_trash_cleanup() {
    open_during_cleanup(true);
}

struct Placed;

impl Drop for Placed {
    fn drop(&mut self) {
        unsafe {
            std::env::remove_var("UKSF_TELEMETRY_DIR");
        }
    }
}

fn admit(issuer: &str) -> String {
    super::super::telemetry_token(Raw("\"secret\"".into()), Raw(format!("\"{issuer}\"")));
    let started = Instant::now();
    while super::super::runtime_test::token_state() == "pending" && started.elapsed() < WITHIN {
        std::thread::sleep(Duration::from_millis(10));
    }
    super::super::runtime_test::token_state()
}

fn seal_and_await_receipt() -> (String, String) {
    super::super::telemetry(Raw("[1,2,3,4]".into()), Raw(r#"[[0,"purge",1,2,3,0,0,0,0,0,0,"amov","STAND","",1]]"#.into()));
    let started = Instant::now();
    let mut receipt = String::new();
    while receipt.is_empty() && started.elapsed() < WITHIN {
        receipt = super::super::telemetry_flush(Raw("10000".into()));
        std::thread::sleep(Duration::from_millis(25));
    }
    (receipt, super::super::runtime_test::field(&super::super::telemetry_status(), 3))
}

#[test]
fn a_seal_is_receipted_while_the_retention_thread_deletes_a_folder() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-purge");
    let issuer = super::super::receipt_server::ReceiptServer::committed();
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &*root);
    }
    let _placed = Placed;
    let (reached_tx, reached) = std::sync::mpsc::channel();
    let (release, release_rx) = std::sync::mpsc::channel();
    let (purged_tx, purged) = std::sync::mpsc::channel();
    *PAUSE_PURGE.lock().unwrap() = Some(PurgePause { target: root.join("purge-old").join("1"), reached: reached_tx, release: release_rx, purged: purged_tx });
    assert_eq!(super::super::open_ready("purge-live", "client"), "ok");
    assert_eq!(admit(&issuer.base()), "stored");
    let aged = aged_producer(&root, "purge-old");
    super::super::upload::nudge_retention();
    let thread = reached.recv_timeout(WITHIN);
    let (receipt, sha) = seal_and_await_receipt();
    let _ = release.send(());
    let finished = purged.recv_timeout(WITHIN);
    *PAUSE_PURGE.lock().unwrap() = None;
    assert_eq!(thread.as_deref(), Ok("uksf-telemetry-retain"), "the production retention thread never reached the delete");
    assert_eq!(receipt, format!("[\"committed\",\"{sha}\",\"purge-live\",\"1\",1]"), "the seal and its receipt waited for the retention delete");
    assert_eq!(finished, Ok(()), "the retention delete never finished");
    assert!(!aged.exists(), "the expired folder was kept");
    assert!(root.join("purge-old").is_dir(), "the live run parent was removed during trash deletion");
}

#[test]
fn a_leftover_trash_folder_is_deleted_by_the_next_sweep_and_never_uploaded() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-retain-leftover");
    let trash = root.join("run").join("1.123.removing");
    fs::create_dir_all(&trash).unwrap();
    fs::write(trash.join("000001.seg.gz"), b"half removed").unwrap();
    assert!(super::super::layout::producers(&root).unwrap().is_empty(), "discovery picked up a trash folder");
    super::sweep(&root);
    assert!(!trash.exists(), "the leftover trash folder was kept");
    assert!(root.join("run").is_dir(), "the live run parent was removed during leftover cleanup");
}
