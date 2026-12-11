use super::*;

fn producer(root: &Path, id: &str, token: Option<&str>, seconds: u64) -> PathBuf {
    let dir = root.join("run1").join(id);
    fs::create_dir_all(&dir).unwrap();
    if let Some(token) = token {
        super::super::super::credential::write(&dir, token).unwrap();
    }
    let path = dir.join("000001.seg");
    fs::write(&path, format!("producer {id}")).unwrap();
    fs::File::options().write(true).open(&path).unwrap().set_modified(UNIX_EPOCH + Duration::from_secs(seconds)).unwrap();
    path
}

#[test]
fn new_uploader_uses_each_old_and_new_producer_token() {
    let root = spool("new-launch");
    let old = producer(&root, "7", Some("old-secret"), 1000);
    let new = producer(&root, "8", Some("new-secret"), 2000);
    let (port, handle) = serve(vec![Act::Commit, Act::Commit]);
    let mut uploader = Uploader::immediate(root);
    uploader.configure("client", &format!("http://127.0.0.1:{port}"), "new-secret");
    let now = Instant::now();
    uploader.tick(now);
    uploader.tick(now);
    let seen = handle.join().unwrap();
    assert_eq!(seen[0].auth.as_deref(), Some("Bearer old-secret"));
    assert_eq!(seen[1].auth.as_deref(), Some("Bearer new-secret"));
    assert_eq!(seen[0].url, "/collector/runs/run1/producers/7/segments/1");
    assert_eq!(seen[1].url, "/collector/runs/run1/producers/8/segments/1");
    assert!(!old.exists());
    assert!(!new.exists());
}

#[test]
fn missing_token_for_open_segment_is_reported_and_retained() {
    let root = spool("missing-open-token");
    let sealed = producer(&root, "7", None, 1000);
    let open = sealed.with_extension("open");
    fs::rename(sealed, &open).unwrap();
    let mut uploader = Uploader::immediate(root);
    uploader.configure("client", "http://127.0.0.1:1", "current");
    uploader.tick(Instant::now());
    assert!(open.exists());
    assert_eq!(uploader.pending, 1);
    assert_eq!(uploader.last_error(), "missing producer token");
}

#[test]
fn missing_and_rejected_tokens_retain_old_data_without_blocking_new_data() {
    let root = spool("unavailable-token");
    let missing = producer(&root, "7", None, 1000);
    let expired = producer(&root, "8", Some("expired"), 2000);
    let current = producer(&root, "9", Some("current"), 3000);
    let (port, handle) = serve(vec![Act::Denied, Act::Commit]);
    let mut uploader = Uploader::immediate(root);
    uploader.configure("client", &format!("http://127.0.0.1:{port}"), "current");
    let now = Instant::now();
    uploader.tick(now);
    uploader.tick(now);
    let seen = handle.join().unwrap();
    assert_eq!(seen[0].auth.as_deref(), Some("Bearer expired"));
    assert_eq!(seen[1].auth.as_deref(), Some("Bearer current"));
    assert!(missing.exists());
    assert!(expired.exists());
    assert!(!current.exists());
    assert_eq!(uploader.token_state(), "tokenRejected");
}
