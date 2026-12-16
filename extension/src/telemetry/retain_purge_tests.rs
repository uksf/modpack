use std::fs;
use std::time::{Duration, Instant};

use super::tests::{aged_producer, PurgePause, PAUSE_PURGE};
use crate::raw::Raw;

const WITHIN: Duration = Duration::from_secs(10);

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
