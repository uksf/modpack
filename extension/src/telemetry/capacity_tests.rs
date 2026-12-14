#[path = "leftover_tests.rs"]
mod leftover_tests;

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::{self, CLIENT_CAP};
use super::uploader::Uploader;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-cap-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn place(slot: &str, launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: slot.into(), launch: launch.into() }
}

fn plant(dir: &Path, name: &str, bytes: u64) -> PathBuf {
    fs::create_dir_all(dir).unwrap();
    let path = dir.join(name);
    fs::File::create(&path).unwrap().set_len(bytes).unwrap();
    path
}

fn capture(root: &Path, slot: &Slot, role: &str, run: &str) -> (u64, u64) {
    let mut session = Session::open(root, slot, run, "1", role, Limits::for_role(role)).unwrap();
    session.push("[1,2,3,4]", r#"[[0,"current",1]]"#).unwrap();
    let dropped = session.dropped();
    let done = session.seal().unwrap();
    (dropped, done.rows)
}

fn saturated_prior_does_not_stop(role: &str, slot_name: &str) {
    let root = temp(&format!("prior-{role}"));
    let current = place(slot_name, "launch-new");
    let earlier = Slot { launch: "launch-old".into(), ..current.clone() };
    let prior_dir = identity::producer_dir(&root, &earlier, "run9", "3");
    let cap = spool_types::role_cap(role);
    let prior = plant(&prior_dir, "000001.seg.gz", cap);
    let aged = plant(&prior_dir, "000002.seg.gz", 32);
    fs::write(&aged, vec![7_u8; 32]).unwrap();
    super::retain::set_age(&aged, Duration::from_secs(31 * 24 * 60 * 60)).unwrap();

    let (dropped, rows) = capture(&root, &current, role, "run1");
    assert_eq!(dropped, 0, "{role} dropped the new launch because a prior launch filled the cap");
    assert_eq!(rows, 1, "{role} did not seal the new launch");
    let written = identity::producer_dir(&root, &current, "run1", "1").join("000001.seg.gz");
    assert!(written.exists(), "{role} wrote no segment for the new launch");
    assert_eq!(fs::metadata(&prior).unwrap().len(), cap, "{role} changed a prior launch");
    assert_eq!(fs::read(&aged).unwrap(), vec![7_u8; 32], "{role} moved an earlier uncopied launch");

    fs::remove_dir_all(identity::launch_dir(&root, &earlier)).unwrap();
    let (dropped, rows) = capture(&root, &current, role, "run2");
    assert_eq!(dropped, 0, "{role} dropped after the copied launch folder was deleted");
    assert_eq!(rows, 1, "{role} did not seal after the copied launch folder was deleted");
}

#[test]
fn a_saturated_prior_dedicated_launch_does_not_stop_capture() {
    saturated_prior_does_not_stop("server", "dedi");
}

#[test]
fn a_saturated_prior_hc_launch_does_not_stop_capture() {
    saturated_prior_does_not_stop("hc", "hc-0");
}

#[test]
fn a_saturated_prior_client_launch_still_drops_new_rows() {
    let root = temp("client-prior");
    let current = place("client", "launch-new");
    let earlier = Slot { launch: "launch-old".into(), ..current.clone() };
    let prior = plant(&identity::producer_dir(&root, &earlier, "run9", "3"), "000004.seg.gz", CLIENT_CAP);
    let (dropped, rows) = capture(&root, &current, "client", "run1");
    assert_eq!(dropped, 1, "client ignored a saturated prior launch");
    assert_eq!(rows, 0, "client sealed a row over the slot cap");
    assert_eq!(fs::metadata(&prior).unwrap().len(), CLIENT_CAP);
}

#[test]
fn a_saturated_current_dedicated_launch_still_drops() {
    let root = temp("current-dedi");
    let current = place("dedi", "launch-new");
    let planted = plant(&identity::producer_dir(&root, &current, "run1", "1"), "000001.seg.gz", spool_types::HOST_CAP);
    let (dropped, rows) = capture(&root, &current, "server", "run1");
    assert_eq!(dropped, 1, "a full current launch did not drop the next row");
    assert_eq!(rows, 0);
    assert_eq!(fs::metadata(&planted).unwrap().len(), spool_types::HOST_CAP);
}

#[test]
fn host_uploader_leaves_aged_current_and_prior_launches_untouched() {
    let root = temp("retain");
    let current = place("dedi", "launch-new");
    let aged = plant(&identity::producer_dir(&root, &current, "run1", "1"), "000001.seg.gz", 24);
    fs::write(&aged, b"aged-current").unwrap();
    super::retain::set_age(&aged, Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
    let earlier = Slot { launch: "launch-old".into(), ..current.clone() };
    let prior = plant(&identity::producer_dir(&root, &earlier, "run9", "3"), "000003.seg.gz", 16);
    fs::write(&prior, b"aged-prior").unwrap();
    super::retain::set_age(&prior, Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &current);
    uploader.tick(std::time::Instant::now());
    assert_eq!(fs::read(&aged).unwrap(), b"aged-current");
    assert_eq!(fs::read(&prior).unwrap(), b"aged-prior");
}

#[test]
fn host_bytes_do_not_count_toward_client_capacity() {
    let root = temp("host-shared");
    plant(&root.join("srv/dedi/launch/run/1"), "000001.seg.gz", CLIENT_CAP);
    let slot = identity::for_role("client").unwrap();
    assert_eq!(capture(&root, &slot, "client", "run"), (0, 1));
}

fn filled(root: &Path, cap: u64) -> Session {
    let limits = Limits { block_age: Duration::ZERO, max_age: Duration::from_secs(3600), disk_cap: cap, ..Limits::for_role("server") };
    let mut session = Session::open(root, &place("dedi", "launch-a"), "run1", "1", "server", limits).unwrap();
    for index in 0..400 {
        session.push("[1,2,3,4]", &format!(r#"[[0,"row-{index}-{}",1]]"#, index * 7919)).unwrap();
        session.poll(std::time::Instant::now()).unwrap();
        if session.dropped() > 0 {
            break;
        }
    }
    assert!(session.dropped() > 0, "the cap was never reached");
    session
}

fn segment(root: &Path) -> u64 {
    fs::metadata(identity::producer_dir(root, &place("dedi", "launch-a"), "run1", "1").join("000001.seg.gz")).unwrap().len()
}

#[test]
fn sealing_at_the_cap_keeps_the_gzip_scratch_inside_it() {
    let root = temp("scratch-live");
    let session = filled(&root, 8192);
    let before = super::disk::tree_bytes(&identity::launch_dir(&root, &place("dedi", "launch-a"))).unwrap();
    session.seal().unwrap();
    assert!(before + segment(&root) <= 8192, "peak {} + {} passed the cap", before, segment(&root));
}

#[test]
fn recovering_at_the_cap_keeps_the_gzip_scratch_inside_it() {
    let root = temp("scratch-recover");
    drop(filled(&root, 8192));
    let before = super::disk::tree_bytes(&identity::launch_dir(&root, &place("dedi", "launch-a"))).unwrap();
    Session::open(&root, &place("dedi", "launch-a"), "run1", "1", "server", Limits::for_role("server")).unwrap();
    assert!(before + segment(&root) <= 8192, "peak {} + {} passed the cap", before, segment(&root));
}

#[test]
fn admission_does_not_rewalk_a_large_backlog_per_batch() {
    let root = temp("walks");
    let backlog = identity::producer_dir(&root, &place("dedi", "launch-a"), "run0", "2");
    for index in 0..300 {
        plant(&backlog, &format!("{:06}.seg.gz", index + 1), 64);
    }
    let limits = Limits { block_age: Duration::ZERO, max_age: Duration::from_secs(3600), ..Limits::for_role("server") };
    let mut session = Session::open(&root, &place("dedi", "launch-a"), "run1", "1", "server", limits).unwrap();
    let before = super::disk::WALKS.with(std::cell::Cell::get);
    for index in 0..50 {
        session.push("[1,2,3,4]", &format!(r#"[[0,"batch-{index}",1]]"#)).unwrap();
        session.poll(std::time::Instant::now()).unwrap();
    }
    let walks = super::disk::WALKS.with(std::cell::Cell::get) - before;
    assert!(walks <= 2, "admission walked the spool {walks} times for 50 batches");
    assert_eq!(session.dropped(), 0);
}
