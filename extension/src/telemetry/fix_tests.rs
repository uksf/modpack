use std::fs;
use std::time::{Duration, SystemTime};

use super::disk;
use super::identity::Slot;
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;

fn temp(name: &str) -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-fix-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn slot(launch: &str) -> Slot {
    Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: launch.to_string() }
}

fn limits(disk_cap: u64) -> Limits {
    Limits {
        max_bytes: 4 * 1024 * 1024,
        max_age: Duration::from_secs(3600),
        block_age: Duration::ZERO,
        sync_age: Duration::from_secs(3600),
        disk_cap,
    }
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",1,2,3,0,0,0,0,0,0,"amov","STAND","",1]]"#)
}

fn open(root: &std::path::Path, launch: &str, disk_cap: u64) -> Session {
    Session::open(root, &slot(launch), "run1", "1", "server", limits(disk_cap)).unwrap()
}

#[test]
fn two_rotations_with_an_upload_between_them_get_different_numbers() {
    let root = temp("reuse");
    {
        let mut session = open(&root, "launch-a", HOST_CAP);
        session.push("[1,2,3,4]", &rows("a")).unwrap();
        session.seal().unwrap();
    }
    let dir = super::identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::remove_file(dir.join("000001.seg.gz")).unwrap();
    {
        let mut session = open(&root, "launch-a", HOST_CAP);
        session.push("[1,2,3,4]", &rows("b")).unwrap();
        session.seal().unwrap();
    }
    assert!(!dir.join("000001.seg.gz").exists());
    assert!(dir.join("000002.seg.gz").exists());
    let slot_dir = super::identity::slot_dir(&root, &slot("launch-a"));
    let mark = fs::read_to_string(slot_dir.join("wire.hwm")).unwrap();
    assert!(mark.lines().any(|line| line == "run1\t1\t2"), "{mark}");
}

#[test]
fn a_job_scan_error_is_not_an_empty_queue() {
    let file = temp("jobs").join("not-a-slot");
    fs::write(&file, b"x").unwrap();
    assert!(super::queue::list_jobs(&file).is_err());
}

#[test]
fn a_segment_scan_error_does_not_start_at_one() {
    let root = temp("scan");
    let file = root.join("not-a-dir");
    fs::write(&file, b"x").unwrap();
    assert!(super::segno::allocate(&file, "run", "1").is_err());
    assert!(!root.join("000001.open").exists());
}

#[test]
fn recovery_gzips_the_prefix_without_rewriting_the_source() {
    let root = temp("prefix");
    let dir = root.join("seg");
    fs::create_dir_all(&dir).unwrap();
    let open_path = dir.join("000001.open");
    let complete = b"H\trun1\t1\tserver\t1\t10\t0\t0\nR\t0\tkeep\n";
    let mut torn = complete.to_vec();
    torn.extend_from_slice(b"R\t0\tparti");
    fs::write(&open_path, &torn).unwrap();
    let old = SystemTime::now().checked_sub(Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
    fs::File::options().write(true).open(&open_path).unwrap().set_modified(old).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = fs::metadata(&open_path).unwrap().permissions();
        perms.set_mode(0o444);
        fs::set_permissions(&open_path, perms).unwrap();
    }
    let sealed = disk::salvage_open(&open_path).unwrap().unwrap();
    assert!(!open_path.exists());
    assert_eq!(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap(), complete);
    let modified = fs::metadata(&sealed).unwrap().modified().unwrap();
    assert!(modified < SystemTime::now() - Duration::from_secs(30 * 24 * 60 * 60));
}

#[test]
fn both_names_finish_the_barrier_before_the_source_is_removed() {
    let root = temp("both");
    let dir = root.join("seg");
    fs::create_dir_all(&dir).unwrap();
    let open_path = dir.join("000002.open");
    let dest = dir.join("000002.seg.gz");
    fs::write(&open_path, b"H\tkeep\n").unwrap();
    fs::write(&dest, b"published-gzip").unwrap();
    disk::salvage_open(&open_path).unwrap();
    assert!(!open_path.exists());
    assert_eq!(disk::gunzip(&fs::read(&dest).unwrap()).unwrap(), b"H\tkeep\n");
}

#[test]
fn the_cap_includes_the_header_of_a_new_segment() {
    let root = temp("header-cap");
    let dir = super::identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::create_dir_all(&dir).unwrap();
    let stamp = "[1,2,3,4]";
    let body = rows("next");
    let (decoded, _) = super::frames::groups(stamp, &body);
    let encoded = super::format::encode_batch(&decoded[0].stamp, &decoded[0].rows);
    let planted = dir.join("000009.seg.gz");
    fs::write(&planted, vec![3_u8; 80]).unwrap();
    let mut session = open(&root, "launch-a", 80 + encoded.len() as u64);
    session.push(stamp, &body).unwrap();
    assert_eq!(session.dropped(), 1);
    assert!(!dir.join("000001.open").exists());
    assert!(!dir.join("000010.open").exists());
    assert_eq!(fs::read(&planted).unwrap(), vec![3_u8; 80]);
}

#[test]
fn a_size_walk_of_a_file_is_an_inventory_error() {
    let file = temp("not-dir").join("file");
    fs::write(&file, b"x").unwrap();
    let error = disk::tree_bytes(&file).unwrap_err();
    assert!(disk::is_inventory(&error));
}

#[test]
fn a_removed_file_during_a_size_walk_counts_as_removed() {
    let dir = temp("walk");
    for index in 0..300 {
        fs::write(dir.join(format!("f{index:04}")), vec![1_u8; 64]).unwrap();
    }
    let walking = dir.clone();
    let handle = std::thread::spawn(move || {
        let mut results = Vec::new();
        for _ in 0..30 {
            results.push(disk::tree_bytes(&walking));
        }
        results
    });
    for index in 0..300 {
        let _ = fs::write(dir.join(format!("f{index:04}")), b"");
        let _ = fs::remove_file(dir.join(format!("f{index:04}")));
    }
    for result in handle.join().unwrap() {
        assert!(result.is_ok(), "{result:?}");
    }
}

#[cfg(unix)]
#[test]
fn an_inventory_error_does_not_drop_the_batch() {
    use std::os::unix::fs::PermissionsExt;
    let root = temp("inventory");
    let mut session = open(&root, "launch-a", HOST_CAP);
    let slot_dir = super::identity::slot_dir(&root, &slot("launch-a"));
    fs::set_permissions(&slot_dir, fs::Permissions::from_mode(0)).unwrap();
    let error = session.push("[1,2,3,4]", &rows("kept")).unwrap_err();
    assert!(disk::is_inventory(&error));
    assert_eq!(session.dropped(), 0);
    fs::set_permissions(&slot_dir, fs::Permissions::from_mode(0o755)).unwrap();
    session.poll(std::time::Instant::now()).unwrap();
    assert_eq!(session.dropped(), 0);
    let done = session.seal().unwrap();
    assert_eq!(done.rows, 1);
}

#[test]
fn a_losing_open_starts_no_maintenance() {
    if let Ok(dir) = std::env::var("UKSF_LOSING_OPEN") {
        let result = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
        let started = super::owner::maintenance_started();
        let _ = fs::write(std::path::Path::new(&dir).join("result"), format!("{result}\n{started}"));
        std::process::exit(0);
    }
    let _runtime = super::runtime_lock();
    let root = temp("loser");
    let probe = root.join("probe");
    fs::create_dir_all(&probe).unwrap();
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "dedi");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let opened = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .arg("a_losing_open_starts_no_maintenance")
        .env("UKSF_LOSING_OPEN", &probe)
        .env("UKSF_TELEMETRY_DIR", &root)
        .env("UKSF_TELEMETRY_SERVER", "srv")
        .env("UKSF_TELEMETRY_SLOT", "dedi")
        .env("UKSF_TELEMETRY_LAUNCH", "launch-a")
        .output()
        .unwrap();
    let body = fs::read_to_string(probe.join("result")).unwrap_or_default();
    assert!(body.starts_with("error:"), "child {body:?} status {:?} stderr {}", output.status.code(), String::from_utf8_lossy(&output.stderr));
    assert!(body.trim_end().ends_with("false"), "{body}");
    assert_eq!(super::telemetry_seal(), "ok");
    for _ in 0..80 {
        let status = super::telemetry_status();
        if status.contains("sealed") || status.contains("error") {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
    unsafe {
        std::env::remove_var("UKSF_TELEMETRY_DIR");
        std::env::remove_var("UKSF_TELEMETRY_SERVER");
        std::env::remove_var("UKSF_TELEMETRY_SLOT");
        std::env::remove_var("UKSF_TELEMETRY_LAUNCH");
    }
}

#[test]
fn the_writer_fixture_is_a_gzip_of_header_and_rows() {
    let root = temp("fixture");
    let dir = root.join("v3").join("srv").join("dedi").join("launch-a").join("run1").join("1");
    fs::create_dir_all(&dir).unwrap();
    let plain = b"H\trun1\t1\tserver\t1\t1700000000000\t250\t3\nS\t1\t2\t3\t4\nR\t0\t2:9\t15360.123\t15860.5\t1.25\t0.1\t0.2\t0.3\t4.5\t0\t0\tamov\tSTAND\t\t1\n";
    let open_path = dir.join("000001.open");
    fs::write(&open_path, plain).unwrap();
    let fixture = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../dev_harness/lifecycle/fixtures/writer-segment.bin");
    let before = fs::read(&fixture).unwrap();
    let sealed = disk::seal_open(&open_path).unwrap();
    let generated = disk::gunzip(&fs::read(&sealed.path).unwrap()).unwrap();
    assert_eq!(generated, plain);
    assert_eq!(disk::gunzip(&before).unwrap(), generated, "fixture payload diverged from the generated payload");
    assert_eq!(fs::read(&fixture).unwrap(), before, "tracked fixture was rewritten");
}
