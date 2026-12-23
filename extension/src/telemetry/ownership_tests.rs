use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::identity::{self, Slot};
use super::spool::{Limits, Session};
use super::uploader::Uploader;

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-own-{name}"))
}

fn slot(name: &str, launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: launch.into() }
}

fn plant_earlier(root: &Path, place: &Slot) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
    let earlier = Slot { launch: "launch-old".into(), ..place.clone() };
    let sealed_dir = identity::producer_dir(root, &earlier, "run9", "3");
    let token_dir = identity::producer_dir(root, &earlier, "run9", "4");
    fs::create_dir_all(&sealed_dir).unwrap();
    fs::create_dir_all(&token_dir).unwrap();
    let open = sealed_dir.join("000001.open");
    let sealed = sealed_dir.join("000002.seg.gz");
    let aged = sealed_dir.join("000003.seg.gz");
    let token = token_dir.join("upload.credential");
    fs::write(&open, b"earlier-open\n").unwrap();
    fs::write(&sealed, b"earlier-sealed").unwrap();
    fs::write(&aged, b"earlier-aged").unwrap();
    fs::write(&token, b"secret").unwrap();
    super::retain::set_age(&aged, Duration::from_secs(31 * 24 * 60 * 60)).unwrap();
    (open, sealed, aged, token)
}

fn touched(open: &Path, sealed: &Path, aged: &Path, token: &Path) -> Vec<&'static str> {
    let mut found = Vec::new();
    if fs::read(open).ok().as_deref() != Some(b"earlier-open\n".as_slice()) {
        found.push("opened-or-resealed");
    }
    if fs::read(sealed).ok().as_deref() != Some(b"earlier-sealed".as_slice()) {
        found.push("uploaded-or-deleted");
    }
    if fs::read(aged).ok().as_deref() != Some(b"earlier-aged".as_slice()) {
        found.push("deleted");
    }
    if fs::read(token).ok().as_deref() != Some(b"secret".as_slice()) {
        found.push("deleted-token");
    }
    if open.with_file_name("000001.seg.gz").exists() {
        found.push("resealed");
    }
    found
}

fn accept_uploads() -> u16 {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    std::thread::spawn(move || {
        while let Ok(Some(mut request)) = server.recv_timeout(Duration::from_secs(2)) {
            let url = request.url().to_string();
            let sha = request
                .headers()
                .iter()
                .find(|item| item.field.equiv("X-Uksf-Sha256"))
                .map(|item| item.value.as_str().to_string())
                .unwrap_or_default();
            let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
            let body = format!(
                r#"{{"status":"committed","sha256":"{sha}","run":"{}","producer":{},"segNo":{}}}"#,
                parts.get(2).copied().unwrap_or(""),
                parts.get(4).copied().unwrap_or("0"),
                parts.get(6).copied().unwrap_or("0")
            );
            let _ = request.as_reader().read_to_end(&mut Vec::new());
            let _ = request.respond(tiny_http::Response::from_string(body).with_status_code(200));
        }
    });
    port
}

fn later_writer(role: &str, name: &str) {
    let root = temp(role);
    let place = slot(name, "launch-new");
    let (open, sealed, aged, token) = plant_earlier(&root, &place);
    let mut session = Session::open(&root, &place, "run1", "1", role, Limits::for_role(role)).unwrap();
    session.push("[2026,12,11,3600,4]", r#"[[0,"current",1]]"#).unwrap();
    session.seal().unwrap();
    let port = accept_uploads();
    let current = identity::producer_dir(&root, &place, "run1", "1").join("000001.seg.gz");
    assert!(current.exists(), "{role} sealed no segment");
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place);
    uploader.configure(role, &format!("http://127.0.0.1:{port}"));
    super::upload::drain_fixture::until_settled(&mut uploader, std::time::Instant::now(), std::time::Duration::from_secs(10), |_| {
        current.exists().then(|| format!("{role} current launch was not acknowledged"))
    });
    let found = touched(&open, &sealed, &aged, &token);
    assert!(found.is_empty(), "{role} writer touched an earlier launch: {found:?}");
    assert_eq!(uploader.launched(), ["/telemetry/runs/run1/producers/1/segments/1"], "{role} uploaded an earlier launch or skipped its own");
}

#[test]
fn a_later_server_writer_leaves_an_earlier_launch_untouched() {
    later_writer("server", "dedi");
}

#[test]
fn a_later_hc_writer_leaves_an_earlier_launch_untouched() {
    later_writer("hc", "hc-0");
}

#[test]
fn a_client_still_uploads_an_earlier_launch() {
    let root = temp("client");
    let place = slot("client", "launch-new");
    let earlier = Slot { launch: "launch-old".into(), ..place.clone() };
    let path = identity::producer_dir(&root, &earlier, "run9", "3").join("000004.seg.gz");
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(&path, b"old-launch").unwrap();
    let port = accept_uploads();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place);
    uploader.configure("client", &format!("http://127.0.0.1:{port}"));
    fs::write(path.parent().unwrap().join("upload.credential"), format!("http://127.0.0.1:{port}\ntoken")).unwrap();
    super::upload::drain_fixture::until_settled(&mut uploader, std::time::Instant::now(), std::time::Duration::from_secs(10), |_| {
        path.exists().then(|| format!("client did not upload {}", path.display()))
    });
    assert!(!path.exists(), "client left an earlier launch unuploaded");
}
