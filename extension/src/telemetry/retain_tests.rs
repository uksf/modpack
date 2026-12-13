use std::fs;
use std::time::{Duration, SystemTime};

use super::{remove_expired, set_age};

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
