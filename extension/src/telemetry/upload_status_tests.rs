use std::fs;
use std::time::Duration;

use super::super::identity::Slot;
use super::super::receipt_server::ReceiptServer;
use super::super::uploader::Uploader;
use super::super::runtime_test::field;

fn client_slot(launch: &str) -> Slot {
    Slot { server: "srv".into(), slot: "client".into(), launch: launch.into() }
}

#[test]
fn missing_token_survives_another_upload_error() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-status-token");
    let place = client_slot("launch-a");
    let missing = super::super::identity::producer_dir(&root, &place, "run1", "2");
    let posted = super::super::identity::producer_dir(&root, &place, "run1", "7");
    fs::create_dir_all(&missing).unwrap();
    fs::create_dir_all(&posted).unwrap();
    fs::write(missing.join("000001.seg.gz"), b"segment").unwrap();
    fs::write(posted.join("000001.seg.gz"), b"segment").unwrap();
    fs::write(posted.join("upload.token"), "disk-token").unwrap();
    let server = ReceiptServer::start(|_, _| (409, "no".to_string()));
    let base = server.base();
    let mut uploader = Uploader::new(root.clone());
    uploader.place(&root, &place);
    uploader.configure("client", &base);
    super::drain_fixture::until_settled(&mut uploader, std::time::Instant::now(), std::time::Duration::from_secs(10), |uploader| {
        (!uploader.last_error().contains("409")).then(|| format!("conflict for {} did not settle: {}", posted.display(), uploader.last_error()))
    });
    assert!(uploader.last_error().contains("409"), "{}", uploader.last_error());
    assert!(!missing.join("upload.token").exists(), "missing producer gained a token");

    {
        let mut published = super::lock(&super::PUBLISHED);
        published.role = "client".into();
    }
    super::publish(&uploader);
    let status = super::format_status(&super::Writer::idle(), "");

    assert_eq!(field(&status, 7), "http 409", "{status}");
    assert_eq!(field(&status, 8), "missing", "{status}");
}

#[test]
fn status_returns_while_the_spool_boundary_is_held() {
    let _runtime = super::super::runtime_lock();
    let (held_tx, held_rx) = std::sync::mpsc::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
    let holder = std::thread::spawn(move || {
        super::super::owner::publication(|| {
            held_tx.send(()).unwrap();
            let _ = release_rx.recv_timeout(Duration::from_secs(5));
        })
    });
    held_rx.recv().unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || tx.send(super::super::telemetry_status()).unwrap());
    let status = rx.recv_timeout(Duration::from_secs(2)).map(|status| field(&status, 0));
    release_tx.send(()).unwrap();
    holder.join().unwrap();
    assert!(matches!(status.as_deref(), Ok("idle" | "sealed")), "status waited for the spool boundary or lost its state: {status:?}");
}
