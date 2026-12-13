use std::fs;
use std::time::{Duration, SystemTime};

use super::{remove_expired, set_age};

thread_local! {
    static DELETE_DURING_SCAN: std::cell::RefCell<Option<std::path::PathBuf>> = const { std::cell::RefCell::new(None) };
    static SCAN_FAULT: std::cell::RefCell<Option<(std::path::PathBuf, bool, usize)>> = const { std::cell::RefCell::new(None) };
}

pub(super) fn delete_during_scan(path: &std::path::Path) {
    DELETE_DURING_SCAN.with(|target| {
        if target.borrow().as_deref() == Some(path) {
            fs::remove_file(path).unwrap();
            target.replace(None);
        }
    });
}

pub(super) fn scan_fault(path: &std::path::Path) -> std::io::Result<()> {
    SCAN_FAULT.with(|fault| {
        let mut fault = fault.borrow_mut();
        if let Some((target, remove, count)) = fault.as_mut() && target == path {
            *count += 1;
            if *count == 2 {
                if *remove {
                    fs::remove_dir_all(path)?;
                    return Err(std::io::ErrorKind::NotFound.into());
                }
                return Err(std::io::ErrorKind::PermissionDenied.into());
            }
        }
        Ok(())
    })
}

fn open_client(root: &std::path::Path) {
    let slot = super::super::identity::for_role("client").unwrap();
    super::super::spool::Session::open(root, &slot, "current", "9", "client", super::super::spool::Limits::for_role("client")).unwrap();
}

#[test]
fn client_open_survives_unreadable_host_folder() {
    let root = std::env::temp_dir().join(format!("uksf-s26-host-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let host = root.join("srv/dedi");
    fs::create_dir_all(&host).unwrap();
    SCAN_FAULT.with(|fault| fault.replace(Some((root.join("srv"), false, 0))));
    open_client(&root);
    SCAN_FAULT.with(|fault| fault.replace(None));
    assert!(host.is_dir());
    assert!(root.join("current/9").is_dir());
}

#[test]
fn client_open_survives_run_removed_during_scan() {
    let root = std::env::temp_dir().join(format!("uksf-s26-race-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let run = root.join("old");
    fs::create_dir_all(run.join("1")).unwrap();
    SCAN_FAULT.with(|fault| fault.replace(Some((run.clone(), true, 0))));
    open_client(&root);
    SCAN_FAULT.with(|fault| fault.replace(None));
    assert!(!run.exists());
    assert!(root.join("current/9").is_dir());
}

#[cfg(windows)]
#[test]
fn client_open_survives_locked_old_open() {
    use std::os::windows::fs::OpenOptionsExt;
    let root = std::env::temp_dir().join(format!("uksf-s26-locked-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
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
    let root = std::env::temp_dir().join(format!("uksf-retain-newest-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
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
    let root = std::env::temp_dir().join(format!("uksf-retain-race-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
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
fn old_internal_trees_are_left_alone() {
    let root = std::env::temp_dir().join(format!("uksf-retain-internal-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for name in ["v3", "quarantine"] {
        let dir = root.join(name).join("1");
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
    assert!(root.join("v3/1/old.seg.gz").exists());
    assert!(root.join("quarantine/1/old.seg.gz").exists());
}

#[test]
fn expired_empty_producer_is_removed() {
    let root = std::env::temp_dir().join(format!("uksf-retain-empty-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let dir = root.join("run/1");
    fs::create_dir_all(&dir).unwrap();
    let now = SystemTime::now() + Duration::from_secs(4 * 86400);
    remove_expired(&root, None, now).unwrap();
    assert!(!dir.exists());
    assert!(!root.join("run").exists());
}
