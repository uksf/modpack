use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::disk;

fn temp(name: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("uksf-refusal-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
}

fn slot(name: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: "launch-a".into() }
}

fn place(root: &Path, name: &str) {
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", name);
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
}

fn limits() -> Limits {
    Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::from_secs(3600), block_age: Duration::ZERO, sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP }
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",15360.123,15860.5,1.25,0.1,0.2,0.3,4.5,0,0,"amov","STAND","",1]]"#)
}

struct Restore<'a>(&'a Path);

impl Drop for Restore<'_> {
    fn drop(&mut self) {
        allow_new_files(self.0);
    }
}

fn block_new_files(dir: &Path) -> bool {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap();
        let status = std::process::Command::new("icacls").arg(dir).arg("/deny").arg(format!("{user}:(WD,AD)")).status().unwrap();
        if !status.success() {
            return false;
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0o555)).unwrap();
    }
    fs::File::create(dir.join(".probe")).is_err()
}

fn allow_new_files(dir: &Path) {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap();
        let _ = std::process::Command::new("icacls").arg(dir).arg("/remove:d").arg(user).status();
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o755));
    }
    let _ = fs::remove_file(dir.join(".probe"));
}

fn field(status: &str, index: usize) -> String {
    status.trim_start_matches('[').trim_end_matches(']').split(',').nth(index).unwrap_or("").trim_matches('"').to_string()
}

fn open(root: &Path, name: &str) -> Session {
    Session::open(root, &slot(name), "run1", "1", "server", limits()).unwrap()
}

#[test]
fn a_segment_open_failure_counts_accepted_rows_and_stops() {
    let _runtime = super::runtime_lock();
    let root = temp("open-fail");
    place(&root, "hc-51");
    let opened = super::telemetry_open(crate::raw::Raw("run-refusal".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    let dir = identity::producer_dir(&root, &slot("hc-51"), "run-refusal", "1");
    if !block_new_files(&dir) {
        allow_new_files(&dir);
        return;
    }
    let _restore = Restore(&dir);
    assert_eq!(super::telemetry(crate::raw::Raw("[1,2,3,4]".into()), crate::raw::Raw(rows("one"))), "0");
    assert_eq!(super::telemetry(crate::raw::Raw("[1,2,3,4]".into()), crate::raw::Raw(rows("two"))), "0");
    assert_eq!(super::telemetry_seal(), "ok");
    let mut status = String::new();
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(3) {
        status = super::telemetry_status();
        if field(&status, 0) == "error" && field(&status, 5) == "2" {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    unsafe {
        std::env::remove_var("UKSF_TELEMETRY_DIR");
        std::env::remove_var("UKSF_TELEMETRY_SERVER");
        std::env::remove_var("UKSF_TELEMETRY_SLOT");
        std::env::remove_var("UKSF_TELEMETRY_LAUNCH");
    }
    assert_eq!(field(&status, 0), "error", "writer kept the initial success: {status}");
    assert_eq!(field(&status, 5), "2", "accepted rows were not refused: {status}");
}

#[test]
fn a_refused_marker_batch_counts_rows_not_markers() {
    let root = temp("markers");
    let mut session = open(&root, "hc-f5m");
    let dir = identity::producer_dir(&root, &slot("hc-f5m"), "run1", "1");
    fs::write(dir.join("seg.hwm"), "nope").unwrap();
    let valid = rows("kept");
    let batch = format!("[[\"#\",1,2],[],{}]", &valid[1..valid.len() - 1]);
    let error = session.push("[1,2,3,4]", &batch).unwrap_err();
    assert!(disk::is_inventory(&error), "{error}");
    session.refuse_unwritten();
    assert_eq!(session.dropped(), 2, "markers or empty groups were charged");
}

#[test]
fn an_exhaustion_warning_reaches_the_rpt_once_and_is_drained() {
    let _runtime = super::runtime_lock();
    super::warn::once("f5-drain", "2", 64);
    let first = super::warn::status_field();
    let second = super::warn::status_field();
    super::warn::once("f5-drain", "2", 64);
    let third = super::warn::status_field();
    assert_eq!(first, "segment limit run=f5-drain producer=2 limit=64");
    assert_eq!(second, "");
    assert_eq!(third, "");
}
