use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::identity;
use super::receipt_server::ReceiptServer;
use super::uploader::Uploader;
use crate::raw::Raw;
use super::runtime_test::token_state;

struct Admitted {
    root: crate::test_dir::TestDir,
    dir: PathBuf,
    _resident: Option<ResidentUploadsStopped>,
}

struct ResidentUploadsStopped;

impl Drop for ResidentUploadsStopped {
    fn drop(&mut self) {
        super::owner::resume_uploads();
        unsafe {
            std::env::remove_var("UKSF_TELEMETRY_DIR");
        }
    }
}

fn open_client(name: &str) -> Admitted {
    let root = crate::test_dir::TestDir::new(&format!("uksf-credential-upload-{name}"));
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &*root);
    }
    let stopped = ResidentUploadsStopped;
    assert_eq!(super::open_ready(name, "client"), "ok");
    super::owner::stop_uploads();
    let dir = identity::producer_dir(&root, &identity::for_role("client").unwrap(), name, "1");
    Admitted { root, dir, _resident: Some(stopped) }
}

fn admit(token: &str, url: &str) -> (String, String) {
    let answer = super::telemetry_token(Raw(token.into()), Raw(url.into()));
    let started = Instant::now();
    while token_state() == "pending" && started.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(10));
    }
    (answer, token_state())
}

fn upload_once(admitted: &Admitted, default: &ReceiptServer) -> Uploader {
    fs::write(admitted.dir.join("000099.seg.gz"), b"capture").unwrap();
    let mut uploader = Uploader::new(admitted.root.to_path_buf());
    uploader.place(&admitted.root, &identity::for_role("client").unwrap());
    uploader.configure("client", &default.base());
    uploader.tick(Instant::now());
    uploader
}

fn upload_acknowledged(admitted: &Admitted, default: &ReceiptServer) -> Uploader {
    let mut uploader = upload_once(admitted, default);
    super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(10), |uploader| {
        (uploader.acknowledged() != 1).then(|| format!("credential upload for {} was not acknowledged: {}", admitted.dir.display(), uploader.last_error()))
    });
    uploader
}

fn credential_file(dir: &Path) -> Option<String> {
    fs::read_to_string(dir.join("upload.credential")).ok()
}

fn refused_issuer_reaches_no_listener(name: &str, url: &str) {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let admitted = open_client(name);
    let (answer, state) = admit("\"secret\"", url);
    upload_once(&admitted, &default);
    assert_eq!(default.count(), 0, "a token with issuer {url:?} was sent to the default API");
    assert_eq!(issuer.count(), 0);
    assert_eq!((answer.as_str(), state.as_str()), ("error: invalid upload url", "failed"), "{url}");
    assert_eq!(credential_file(&admitted.dir), None, "{url}");
}

#[test]
fn a_token_without_an_issuer_reaches_no_listener() {
    refused_issuer_reaches_no_listener("missing-url", "");
}

#[test]
fn a_token_with_a_non_http_issuer_reaches_no_listener() {
    refused_issuer_reaches_no_listener("invalid-url", "\"ftp://127.0.0.1:1\"");
}

#[test]
fn a_failed_publication_reaches_no_listener() {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let admitted = open_client("failed-publication");
    fs::create_dir_all(admitted.dir.join("upload.credential.tmp")).unwrap();
    fs::create_dir_all(admitted.dir.join("upload.url.tmp")).unwrap();
    let (answer, state) = admit("\"secret\"", &format!("\"{}\"", issuer.base()));
    upload_once(&admitted, &default);
    assert_eq!(default.count(), 0, "a failed publication sent capture to the default API");
    assert_eq!(issuer.count(), 0, "a failed publication sent capture to the issuer");
    assert_eq!((answer.as_str(), state.as_str()), ("pending", "failed"));
    assert_eq!(credential_file(&admitted.dir), None);
}

#[test]
fn a_different_second_token_keeps_the_first_issuer_and_bearer() {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let admitted = open_client("second-token");
    let first = admit("\"first\"", &format!("\"{}/\"", issuer.base()));
    let second = admit("\"second\"", &format!("\"{}\"", default.base()));
    let uploader = upload_acknowledged(&admitted, &default);
    assert_eq!(default.count(), 0, "the second issuer received capture");
    assert_eq!(first, ("pending".to_string(), "stored".to_string()));
    assert_eq!(second, ("pending".to_string(), "failed".to_string()));
    assert_eq!(credential_file(&admitted.dir), Some(format!("{}\nfirst", issuer.base())));
    let hits = issuer.hits();
    assert_eq!(hits.len(), 1);
    assert_eq!((hits[0].url.as_str(), hits[0].auth.as_str(), hits[0].body.as_slice()), ("/telemetry/runs/second-token/producers/1/segments/99", "Bearer first", b"capture".as_slice()));
    assert_eq!(uploader.acknowledged(), 1);
}

#[test]
fn a_token_with_a_malformed_http_issuer_reaches_no_listener() {
    refused_issuer_reaches_no_listener("malformed-url", "\"http://127.0.0.1:99999\"");
}

#[test]
fn a_token_with_an_issuer_query_reaches_no_listener() {
    refused_issuer_reaches_no_listener("query-url", "\"http://127.0.0.1:1/?run=1\"");
}

#[test]
fn a_token_with_an_issuer_fragment_reaches_no_listener() {
    refused_issuer_reaches_no_listener("fragment-url", "\"http://127.0.0.1:1/#top\"");
}

fn legacy(name: &str, url: Option<&[u8]>) -> Admitted {
    let root = crate::test_dir::TestDir::new(&format!("uksf-credential-legacy-{name}"));
    let dir = identity::producer_dir(&root, &identity::for_role("client").unwrap(), name, "1");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("upload.token"), "old").unwrap();
    if let Some(url) = url {
        fs::write(dir.join("upload.url"), url).unwrap();
    }
    Admitted { root, dir, _resident: None }
}

fn only_hit(server: &ReceiptServer, run: &str) {
    let hits = server.hits();
    assert_eq!(hits.len(), 1, "{hits:?}");
    assert_eq!((hits[0].url.as_str(), hits[0].auth.as_str(), hits[0].body.as_slice()), (format!("/telemetry/runs/{run}/producers/1/segments/99").as_str(), "Bearer old", b"capture".as_slice()));
}

#[test]
fn a_token_only_legacy_folder_uploads_to_the_default_api() {
    let _runtime = super::runtime_lock();
    let (other, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let admitted = legacy("token-only", None);
    upload_acknowledged(&admitted, &default);
    only_hit(&default, "token-only");
    assert_eq!(other.count(), 0);
}

#[test]
fn a_legacy_folder_with_a_valid_url_uploads_to_that_url() {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let admitted = legacy("legacy-url", Some(format!("{}/\n", issuer.base()).as_bytes()));
    upload_acknowledged(&admitted, &default);
    only_hit(&issuer, "legacy-url");
    assert_eq!(default.count(), 0, "a legacy folder with its own url uploaded to the default API");
}

#[test]
fn a_legacy_folder_with_an_unreadable_url_uploads_nowhere() {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let invalid = legacy("invalid-legacy-url", Some(b"ftp://127.0.0.1:1"));
    let unreadable = legacy("unreadable-legacy-url", None);
    fs::create_dir_all(unreadable.dir.join("upload.url")).unwrap();
    let uploaders = [upload_once(&invalid, &default), upload_once(&unreadable, &default)];
    assert_eq!(default.count(), 0, "an unusable legacy url fell back to the default API");
    assert_eq!(issuer.count(), 0);
    assert!(uploaders.iter().all(|uploader| uploader.last_error() == "missing producer token"), "{:?}", uploaders.iter().map(Uploader::last_error).collect::<Vec<_>>());
}

#[test]
fn readmitting_a_token_only_legacy_folder_binds_the_issuer() {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let admitted = open_client("readmit");
    fs::write(admitted.dir.join("upload.token"), "old").unwrap();
    let answer = admit("\"old\"", &format!("\"{}\"", issuer.base()));
    upload_acknowledged(&admitted, &default);
    assert_eq!(default.count(), 0, "a re-admitted legacy token still uploaded to the default API");
    assert_eq!(answer, ("pending".to_string(), "stored".to_string()));
    assert_eq!(credential_file(&admitted.dir), Some(format!("{}\nold", issuer.base())));
    only_hit(&issuer, "readmit");
}
