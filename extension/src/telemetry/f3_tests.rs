use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

use super::disk;
use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::spool_types::HOST_CAP;
use super::uploader::Uploader;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-f3-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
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

fn settle() {
    if super::telemetry_status().contains("open") {
        let _ = super::telemetry_seal();
    }
    for _ in 0..80 {
        let status = super::telemetry_status();
        if status.contains("sealed") || status.contains("error") || status.contains("idle") {
            return;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
}

fn deny_list(dir: &Path) {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").expect("USERNAME");
        let status = std::process::Command::new("icacls").arg(dir).arg("/deny").arg(format!("{user}:(RD)")).status().unwrap();
        assert!(status.success(), "icacls deny");
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0)).unwrap();
    }
}

fn allow_list(dir: &Path) {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").expect("USERNAME");
        let _ = std::process::Command::new("icacls").arg(dir).arg("/remove:d").arg(user).status();
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o755));
    }
}

#[test]
fn two_launches_get_distinct_api_keys() {
    let root = temp("keys");
    {
        let mut first = open(&root, "launch-a");
        first.push("[1,2,3,4]", &rows("a")).unwrap();
        first.seal().unwrap();
    }
    {
        let mut second = open(&root, "launch-b");
        second.push("[1,2,3,4]", &rows("b")).unwrap();
        second.seal().unwrap();
    }
    let second = identity::producer_dir(&root, &slot("launch-b"), "run1", "1");
    assert!(!second.join("000001.seg.gz").exists(), "second launch reused API key (run1, 1, 1)");
    assert!(second.join("000002.seg.gz").exists(), "second launch did not get a distinct API key");
}

#[test]
fn both_names_republish_from_the_source() {
    let dir = temp("both").join("seg");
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
fn a_segment_past_999999_is_refused() {
    let root = temp("bound");
    let mut session = open(&root, "launch-a");
    let dir = identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::write(dir.join("seg.hwm"), "999999").unwrap();
    session.push("[1,2,3,4]", &rows("overflow")).unwrap();
    session.poll(Instant::now()).unwrap();
    assert!(!dir.join("1000000.open").exists());
    assert!(!dir.join("1000000.seg.gz").exists());
    assert!(session.dropped() >= 1, "overflow was accepted, dropped {}", session.dropped());
}

#[test]
fn a_bad_mark_is_inventory_and_both_batches_survive() {
    let root = temp("defer");
    let mut session = open(&root, "launch-a");
    let blocked = identity::slot_dir(&root, &slot("launch-a")).join("blocked");
    fs::create_dir(&blocked).unwrap();
    deny_list(&blocked);
    let first = session.push("[1,2,3,4]", &rows("one"));
    let second = session.push("[1,2,3,4]", &rows("two"));
    allow_list(&blocked);
    let _ = fs::remove_dir(&blocked);
    assert!(first.as_ref().is_err_and(disk::is_inventory), "first push was not inventory: {first:?}");
    assert!(second.as_ref().is_err_and(disk::is_inventory), "second push was not inventory: {second:?}");
    session.seal().unwrap();
    let sealed = identity::producer_dir(&root, &slot("launch-a"), "run1", "1").join("000001.seg.gz");
    let plain = String::from_utf8(disk::gunzip(&fs::read(&sealed).unwrap()).unwrap()).unwrap();
    assert!(plain.contains("one"), "first deferred batch was lost: {plain}");
    assert!(plain.contains("two"), "second deferred batch was lost: {plain}");
}

#[test]
fn a_lookup_failure_is_not_an_empty_queue() {
    let file = temp("lookup").join("not-a-directory");
    fs::write(&file, b"x").unwrap();
    let jobs = super::queue::list_jobs(&file);
    assert!(jobs.is_err(), "lookup failure was an empty queue");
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
    let mut uploader = Uploader::production(root.clone());
    uploader.place(&root, &slot("launch-a"), "run1", "7");
    uploader.configure("server", &format!("http://127.0.0.1:{port}"), "");
    uploader.tick(Instant::now());
    handle.join().unwrap();
    assert!(uploader.last_error().contains("409"), "conflict reason cleared: {}", uploader.last_error());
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
    let opened = super::telemetry_open(crate::raw::Raw("run-a".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    let second = super::telemetry_open(crate::raw::Raw("run-b".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert!(second.starts_with("error: busy"), "new run started during seal: {second}");
    let mut status = String::new();
    for _ in 0..80 {
        status = super::telemetry_status();
        if status.contains("sealed") || status.contains("error") {
            break;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    assert!(status.contains("sealed"), "{status}");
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
    let opened = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    let pushed = super::telemetry(crate::raw::Raw("[1,2,3,4]".into()), crate::raw::Raw(rows("row")));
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
    let opened = super::telemetry_open(crate::raw::Raw("run1".into()), super::producer_id::ProducerId(1), crate::raw::Raw("client".into()));
    assert_eq!(opened, "ok", "{opened}");
    let stored = super::telemetry_token(crate::raw::Raw("secret-token".into()));
    assert_eq!(stored, "ok", "{stored}");
    let place = Slot { server: "srv".into(), slot: "client".into(), launch: "launch-a".into() };
    let token = identity::producer_dir(&root, &place, "run1", "1").join("upload.token");
    assert!(token.exists(), "token was not written");
    super::retain::pass(&root, &identity::slot_dir(&root, &place), HOST_CAP, SystemTime::now()).unwrap();
    assert!(token.exists(), "live writer token was retired");
    assert_eq!(super::telemetry_seal(), "ok");
}

#[test]
fn a_bad_segment_mark_is_inventory() {
    let root = temp("mark");
    let mut session = open(&root, "launch-a");
    let dir = identity::producer_dir(&root, &slot("launch-a"), "run1", "1");
    fs::write(dir.join("seg.hwm"), "nope").unwrap();
    let error = session.push("[1,2,3,4]", &rows("kept")).unwrap_err();
    assert!(disk::is_inventory(&error), "mark lookup was not inventory: {error}");
    let _ = File::open(&dir);
}
