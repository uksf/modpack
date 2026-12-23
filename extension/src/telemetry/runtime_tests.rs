use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::uploader::Uploader;
use super::runtime_test::settle;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-runtime-{name}"))
}

fn slot(launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: "dedi".into(), launch: launch.into() }
}

fn limits() -> Limits {
    Limits { max_bytes: 4 * 1024 * 1024, max_age: Duration::from_secs(3600), block_age: Duration::ZERO, sync_age: Duration::from_secs(3600), disk_cap: HOST_CAP }
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",15360.123,15860.5,1.25,0.1,0.2,0.3,4.5,0,0,"amov","STAND","",1]]"#)
}

fn open(root: &Path, launch: &str) -> Session {
    Session::open(root, &slot(launch), "run1", "1", "server", limits()).unwrap()
}

#[test]
fn two_launches_get_distinct_api_keys() {
    let root = temp("keys");
    {
        let mut first = open(&root, "launch-a");
        first.push("[2026,12,11,3600,4]", &rows("a")).unwrap();
        first.seal().unwrap();
    }
    {
        let mut second = open(&root, "launch-b");
        second.push("[2026,12,11,3600,4]", &rows("b")).unwrap();
        second.seal().unwrap();
    }
    let second = identity::producer_dir(&root, &slot("launch-b"), "run1", "1");
    assert!(!second.join("000001.seg.gz").exists(), "second launch reused API key (run1, 1, 1)");
    assert!(second.join("000002.seg.gz").exists(), "second launch did not get a distinct API key");
}

#[test]
fn a_segment_past_999999_is_refused() {
    let root = temp("bound");
    let mut session = open(&root, "launch-a");
    let dir = identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::write(identity::slot_dir(&root, &slot("launch-a")).join("wire.hwm"), "run1\t1\t999999\n").unwrap();
    session.push("[2026,12,11,3600,4]", &rows("overflow")).unwrap();
    let error = session.poll(Instant::now()).unwrap_err();
    assert!(error.to_string().contains("segment number after 999999 is above 999999"), "{error}");
    session.refuse_unwritten();
    assert!(!dir.join("1000000.open").exists());
    assert!(!dir.join("1000000.seg.gz").exists());
    assert_eq!(session.dropped(), 1, "the refused row was not counted");
}

#[test]
fn a_failed_size_walk_is_inventory_and_both_batches_survive() {
    let root = temp("defer");
    let place = identity::for_role("client").unwrap();
    let mut session = Session::open(&root, &place, "run1", "1", "client", limits()).unwrap();
    super::layout::faults::deny(&root);
    let first = session.push("[2026,12,11,3600,4]", &rows("one"));
    let second = session.push("[2026,12,11,3600,4]", &rows("two"));
    super::layout::faults::allow(&root);
    assert!(first.as_ref().is_err_and(disk::is_inventory), "first push was not inventory: {first:?}");
    assert!(second.as_ref().is_err_and(disk::is_inventory), "second push was not inventory: {second:?}");
    session.seal().unwrap();
    let sealed = identity::producer_dir(&root, &place, "run1", "1").join("000001.seg.gz");
    let plain = String::from_utf8(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap()).unwrap();
    assert!(plain.contains("one"), "first deferred batch was lost: {plain}");
    assert!(plain.contains("two"), "second deferred batch was lost: {plain}");
}

#[test]
fn a_lookup_failure_is_not_an_empty_queue() {
    let root = temp("lookup");
    let file = root.join("not-a-directory");
    fs::write(&file, b"x").unwrap();
    let fault = lookup_fault(&file);
    assert!(!fault.exists(), "old exists() guard treats this as absent");
    let meta = fs::metadata(&fault).expect_err("lookup should fail");
    assert_ne!(meta.kind(), std::io::ErrorKind::NotFound, "absent() treats {meta} as empty");
    assert!(super::queue::list_jobs(&fault).is_err(), "lookup failure was an empty queue");
}

fn lookup_fault(file: &Path) -> PathBuf {
    #[cfg(unix)]
    {
        file.join("child")
    }
    #[cfg(windows)]
    {
        file.with_file_name("bad>name")
    }
}

#[test]
fn a_later_success_keeps_the_conflict_reason() {
    let root = temp("conflict");
    let dir = identity::producer_dir(&root, &slot("launch-a"), "run1", "7");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("000001.seg.gz"), b"conflict").unwrap();
    fs::write(dir.join("000002.seg.gz"), b"later").unwrap();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let handle = std::thread::spawn(move || {
        for _ in 0..2 {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(2)) else { break };
            let url = request.url().to_string();
            let status = if url.ends_with("/1") { 409 } else { 200 };
            let sha = request.headers().iter().find(|item| item.field.equiv("X-Uksf-Sha256")).map(|item| item.value.as_str().to_string()).unwrap_or_default();
            let _ = std::io::Read::read_to_end(request.as_reader(), &mut Vec::new());
            let body = if status == 409 { r#"{"error":"different hash"}"#.to_string() } else { format!(r#"{{"status":"committed","sha256":"{sha}","run":"run1","producer":7,"segNo":2}}"#) };
            let _ = request.respond(tiny_http::Response::from_string(body).with_status_code(status));
        }
    });
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &slot("launch-a"));
    uploader.configure("server", &format!("http://127.0.0.1:{port}"));
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |_| {
        dir.join("000002.seg.gz").exists().then(|| format!("later segment in {} was not acknowledged", dir.display()))
    });
    handle.join().unwrap();
    let conflicted = dir.join("000001.seg.gz");
    assert!(super::upload::drain_fixture::failed_with(conflicted.display(), "http 409"), "{} has no conflict line", conflicted.display());
    let recovered = crate::test_log::lines(&["INFO telemetry upload works again", &conflicted.display().to_string()]);
    assert_eq!(recovered, Vec::<String>::new(), "a later success cleared the conflict");
}

#[test]
fn a_new_run_is_busy_until_the_previous_writer_finishes() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("busy");
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "hc-11");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let opened = super::open_ready("run-a", "server");
    assert_eq!(opened, "ok", "{opened}");
    let second = super::open_ready("run-b", "server");
    assert!(second.starts_with("error: busy"), "new run started during seal: {second}");
    let mut status = String::new();
    for _ in 0..80 {
        status = super::telemetry_status();
        if matches!(super::runtime_test::field(&status, 0).as_str(), "sealed" | "error") {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    assert_eq!(super::runtime_test::field(&status, 0), "sealed", "{status}");
}

#[test]
fn a_writer_error_keeps_the_slot_lock() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("error-lock");
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "hc-12");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let opened = super::open_ready("run1", "server");
    assert_eq!(opened, "ok", "{opened}");
    let pushed = super::telemetry(crate::raw::Raw("[2026,12,11,3600,4]".into()), crate::raw::Raw(rows("row")));
    assert_eq!(pushed, "0", "{pushed}");
    let place = Slot { server: "srv".into(), slot: "hc-12".into(), launch: "launch-a".into() };
    let dir = identity::producer_dir(&root, &place, "run1", "1");
    let open_path = dir.join("000001.open");
    for _ in 0..80 {
        if open_path.exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    assert!(open_path.exists(), "writer never opened a segment");
    fs::create_dir(dir.join("000001.seg.gz")).unwrap();
    assert_eq!(super::telemetry_seal(), "ok");
    let slot_dir = identity::slot_dir(&root, &place);
    let mut released = false;
    for _ in 0..40 {
        if super::lock::SlotLock::acquire(&slot_dir).is_ok() {
            released = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    assert!(!released, "writer I/O failure released the slot lock");
}

#[test]
fn a_live_writer_keeps_its_token() {
    let _runtime = super::runtime_lock();
    settle();
    let root = temp("token");
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "client");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let opened = super::open_ready("run1", "client");
    assert_eq!(opened, "ok", "{opened}");
    let stored = super::telemetry_token(crate::raw::Raw("secret-token".into()), crate::raw::Raw("https://api.example".into()));
    assert_eq!(stored, "pending", "{stored}");
    for _ in 0..200 {
        if super::telemetry_status().ends_with(",\"stored\"]") {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    let place = Slot { server: "srv".into(), slot: "client".into(), launch: "launch-a".into() };
    let token = identity::producer_dir(&root, &place, "run1", "1").join("upload.credential");
    assert!(token.exists(), "token was not written");
    super::owner::with_active(|keep| super::retain::remove_expired(&root, keep, std::time::SystemTime::now())).unwrap();
    assert!(token.exists(), "live writer token was retired");
    assert_eq!(super::telemetry_seal(), "ok");
}

#[test]
fn a_bad_segment_mark_is_inventory() {
    let root = temp("mark");
    let mut session = open(&root, "launch-a");
    let mark = identity::slot_dir(&root, &slot("launch-a")).join("wire.hwm");
    fs::write(&mark, "nope").unwrap();
    session.push("[2026,12,11,3600,4]", &rows("kept")).unwrap();
    let error = session.poll(Instant::now()).unwrap_err();
    assert!(disk::is_inventory(&error), "mark lookup was not inventory: {error}");
    fs::remove_file(&mark).unwrap();
    session.seal().unwrap();
    let sealed = identity::producer_dir(&root, &slot("launch-a"), "run1", "1").join("000001.seg.gz");
    let plain = String::from_utf8(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap()).unwrap();
    assert_eq!(plain.matches("kept").count(), 1, "{plain}");
}
