use std::fs;
use std::time::Duration;

use super::super::identity::{self, Slot};
use super::super::lock::SlotLock;
use super::{adopt, release};

#[test]
fn releasing_a_host_slot_leaves_aged_launch_for_copy_owner() {
    for slot_name in ["dedi", "hc-0"] {
        let root = std::env::temp_dir().join(format!("uksf-release-preserves-{}-{slot_name}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let place = Slot { server: "srv".into(), slot: slot_name.into(), launch: "old".into() };
        let segment = identity::producer_dir(&root, &place, "run", "3").join("000001.seg.gz");
        fs::create_dir_all(segment.parent().unwrap()).unwrap();
        fs::write(&segment, b"pending").unwrap();
        super::super::retain::set_age(&segment, Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
        let slot_dir = identity::slot_dir(&root, &place);
        let slot_lock = SlotLock::acquire(&slot_dir).unwrap();
        adopt(slot_dir, slot_lock);
        release();
        assert_eq!(fs::read(&segment).unwrap(), b"pending", "{slot_name}");
        fs::remove_dir_all(root).unwrap();
    }
}
