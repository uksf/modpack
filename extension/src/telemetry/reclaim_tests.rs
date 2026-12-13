use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::super::identity::{self, Slot};
use super::super::lock::SlotLock;
use super::{adopt, release};

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-reclaim-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn place(slot: &str, launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: slot.into(), launch: launch.into() }
}

fn plant(root: &Path, slot_name: &str, launch: &str, bytes: &[u8], age: Duration) -> PathBuf {
    let path = identity::producer_dir(root, &place(slot_name, launch), "run9", "3").join("000001.seg.gz");
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(&path, bytes).unwrap();
    super::super::retain::set_age(&path, age).unwrap();
    path
}

fn release_slot(root: &Path, slot_name: &str) {
    let slot_dir = identity::slot_dir(root, &place(slot_name, "launch-current"));
    let file_lock = SlotLock::acquire(&slot_dir).unwrap();
    adopt(slot_dir, file_lock);
    release();
}

fn days(count: u64) -> Duration {
    Duration::from_secs(count * 24 * 60 * 60)
}

fn quarantined(root: &Path, slot_name: &str, launch: &str) -> PathBuf {
    root.join("quarantine").join("v3").join("srv").join(slot_name).join(launch).join("run9").join("3").join("000001.seg.gz")
}

#[test]
fn release_reclaims_aged_uncopied_host_launches() {
    for (role, slot_name) in [("dedicated", "dedi"), ("hc", "hc-0")] {
        let root = temp(role);
        let aged = plant(&root, slot_name, "launch-old", b"aged-uncopied", days(31));
        let young = plant(&root, slot_name, "launch-young", b"young-uncopied", days(1));
        let copied = identity::launch_dir(&root, &place(slot_name, "launch-copied"));
        fs::create_dir_all(copied.join("run9").join("3")).unwrap();
        fs::write(copied.join("run9").join("3").join("upload.token"), b"copied").unwrap();
        release_slot(&root, slot_name);
        assert!(!aged.exists(), "{role} left an aged uncopied launch");
        assert_eq!(fs::read(quarantined(&root, slot_name, "launch-old")).unwrap(), b"aged-uncopied");
        assert_eq!(fs::read(&young).unwrap(), b"young-uncopied");
        assert!(!copied.exists(), "{role} left a copied launch");
        assert!(!quarantined(&root, slot_name, "launch-copied").exists());
    }
    let root = temp("client");
    let aged = plant(&root, "client", "launch-old", b"client-aged", days(31));
    release_slot(&root, "client");
    assert_eq!(fs::read(&aged).unwrap(), b"client-aged");
}
