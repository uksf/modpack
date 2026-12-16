use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::identity;
use super::receipt_server::ReceiptServer;
use super::uploader::Uploader;
use crate::raw::Raw;

struct Admitted {
    root: crate::test_dir::TestDir,
    dir: PathBuf,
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

fn open_client(name: &str) -> (Admitted, ResidentUploadsStopped) {
    let root = crate::test_dir::TestDir::new(&format!("uksf-credential-upload-{name}"));
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", &*root);
    }
    super::owner::stop_uploads();
    let stopped = ResidentUploadsStopped;
    assert_eq!(super::open_ready(name, "client"), "ok");
    let dir = identity::producer_dir(&root, &identity::for_role("client").unwrap(), name, "1");
    (Admitted { root, dir }, stopped)
}

fn token_state() -> String {
    super::telemetry_status().trim_end_matches(']').rsplit(',').next().unwrap_or("").trim_matches('"').to_string()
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

fn credential_file(dir: &Path) -> Option<String> {
    fs::read_to_string(dir.join("upload.credential")).ok()
}

fn refused_issuer_reaches_no_listener(name: &str, url: &str) {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let (admitted, _stopped) = open_client(name);
    let (answer, state) = admit("\"secret\"", url);
    upload_once(&admitted, &default);
    assert_eq!((answer.as_str(), state.as_str()), ("error: invalid upload url", "failed"), "{url}");
    assert_eq!(credential_file(&admitted.dir), None, "{url}");
    assert_eq!(default.count(), 0, "a token with issuer {url:?} was sent to the default API");
    assert_eq!(issuer.count(), 0);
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
    let (admitted, _stopped) = open_client("failed-publication");
    fs::create_dir_all(admitted.dir.join("upload.credential.tmp")).unwrap();
    fs::create_dir_all(admitted.dir.join("upload.url.tmp")).unwrap();
    let (answer, state) = admit("\"secret\"", &format!("\"{}\"", issuer.base()));
    upload_once(&admitted, &default);
    assert_eq!((answer.as_str(), state.as_str()), ("pending", "failed"));
    assert_eq!(credential_file(&admitted.dir), None);
    assert_eq!(default.count(), 0, "a failed publication sent capture to the default API");
    assert_eq!(issuer.count(), 0, "a failed publication sent capture to the issuer");
}

#[test]
fn a_different_second_token_keeps_the_first_issuer_and_bearer() {
    let _runtime = super::runtime_lock();
    let (issuer, default) = (ReceiptServer::committed(), ReceiptServer::committed());
    let (admitted, _stopped) = open_client("second-token");
    let first = admit("\"first\"", &format!("\"{}/\"", issuer.base()));
    let second = admit("\"second\"", &format!("\"{}\"", default.base()));
    let uploader = upload_once(&admitted, &default);
    assert_eq!(first, ("pending".to_string(), "stored".to_string()));
    assert_eq!(second, ("pending".to_string(), "failed".to_string()));
    assert_eq!(credential_file(&admitted.dir), Some(format!("{}\nfirst", issuer.base())));
    assert_eq!(default.count(), 0, "the second issuer received capture");
    let hits = issuer.hits();
    assert_eq!(hits.len(), 1);
    assert_eq!((hits[0].url.as_str(), hits[0].auth.as_str(), hits[0].body.as_slice()), ("/telemetry/runs/second-token/producers/1/segments/99", "Bearer first", b"capture".as_slice()));
    assert_eq!(uploader.acknowledged(), 1);
}
