use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};

use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::disk;
use super::runtime_test::{dropped, field, place};

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-refusal-{name}"))
}

fn slot(name: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: "launch-a".into() }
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

#[test]
fn a_segment_open_failure_counts_accepted_rows_and_stops() {
    let _runtime = super::runtime_lock();
    let root = temp("open-fail");
    place(&root, "hc-51");
    let opened = super::open_ready("run-refusal", "server");
    assert_eq!(opened, "ok", "{opened}");
    let dir = identity::producer_dir(&root, &slot("hc-51"), "run-refusal", "1");
    let blocked = block_new_files(&dir);
    let _restore = Restore(&dir);
    assert!(blocked, "the ACL fault did not deny new files in {}", dir.display());
    assert_eq!(super::telemetry(crate::raw::Raw("[2026,12,11,3600,4]".into()), crate::raw::Raw(rows("one"))), "0");
    assert_eq!(super::telemetry(crate::raw::Raw("[2026,12,11,3600,4]".into()), crate::raw::Raw(rows("two"))), "0");
    assert_eq!(super::telemetry_seal(), "ok");
    let mut status = String::new();
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(3) {
        status = super::telemetry_status();
        if field(&status, 0) == "error" && dropped() == 2 {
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
    assert_eq!(dropped(), 2, "accepted rows were not refused: {status}");
}

#[test]
fn a_refused_marker_batch_counts_rows_not_markers() {
    let root = temp("markers");
    let mut session = Session::open(&root, &identity::for_role("client").unwrap(), "run1", "1", "client", limits()).unwrap();
    super::layout::faults::deny(&root);
    let valid = rows("kept");
    let batch = format!("[[\"#\",2026,12,11,1,2],[],{}]", &valid[1..valid.len() - 1]);
    let error = session.push("[2026,12,11,3600,4]", &batch).unwrap_err();
    assert!(disk::is_inventory(&error), "{error}");
    session.refuse_unwritten();
    super::layout::faults::allow(&root);
    assert_eq!(session.dropped(), 2, "markers or empty groups were charged");
}
