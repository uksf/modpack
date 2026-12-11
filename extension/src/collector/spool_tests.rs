use std::fs;
use std::io::{Read, Write};
use std::time::{Duration, Instant};

use super::format;
use super::recover;
use super::spool::{Limits, Session};

fn temp(name: &str) -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-collector-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn limits(max_bytes: u64, max_age: Duration) -> Limits {
    Limits { max_bytes, max_age, block_age: Duration::ZERO, sync_age: Duration::from_secs(3600) }
}

fn rows(id: &str) -> String {
    format!(r#"[[0,"{id}",15360.123,15860.5,1.25,0.1,0.2,0.3,4.5,0,0,"amov","STAND","",1]]"#)
}

fn open(root: &std::path::Path, limits: Limits) -> Session {
    Session::open(root, "run1", "server-server", "server", limits).unwrap()
}

fn first_plain(path: &std::path::Path) -> String {
    let mut file = fs::File::open(path).unwrap();
    format::read_header(&mut file).unwrap();
    let mut rest = Vec::new();
    file.read_to_end(&mut rest).unwrap();
    let blocks = &rest[..rest.len() - format::FOOTER_LEN];
    let mut cursor = std::io::Cursor::new(blocks);
    let mut head = [0_u8; 8];
    cursor.read_exact(&mut head).unwrap();
    let len = u32::from_le_bytes(head[..4].try_into().unwrap()) as usize;
    let mut payload = vec![0_u8; len];
    cursor.read_exact(&mut payload).unwrap();
    String::from_utf8(format::decompress(&payload).unwrap()).unwrap()
}

#[test]
fn seal_writes_segment_manifest_and_keeps_position_text() {
    let root = temp("seal");
    let mut session = open(&root, limits(4 * 1024 * 1024, Duration::from_secs(60)));
    assert_eq!(session.push("[1,2,3,4]", &rows("2:9")).unwrap(), 1);
    session.poll(Instant::now()).unwrap();
    let manifest = session.seal(0, 40).unwrap();
    assert_eq!(manifest.rows, 1);
    assert_eq!(manifest.segments.len(), 1);
    let dir = root.join("run1").join("server-server");
    let text = fs::read_to_string(dir.join("manifest.json")).unwrap();
    assert!(text.contains("\"final\": true"));
    assert!(text.contains("\"compression\": \"lz4\""));
    let body = fs::read(dir.join("000001.seg")).unwrap();
    assert_eq!(&body[body.len() - format::FOOTER_LEN..body.len() - format::FOOTER_LEN + 8], format::END_MAGIC);
    let plain = first_plain(&dir.join("000001.seg"));
    assert!(plain.contains("15360.123"));
    assert!(plain.contains("2:9"));
}

#[test]
fn rotation_splits_at_the_byte_cap() {
    let root = temp("rotate");
    let mut session = open(&root, limits(80, Duration::from_secs(3600)));
    for index in 0..6 {
        session.push("[1,2,3,4]", &rows(&format!("id{index}"))).unwrap();
        session.poll(Instant::now()).unwrap();
    }
    let manifest = session.seal(0, 10).unwrap();
    assert!(manifest.segments.len() >= 2, "segments {}", manifest.segments.len());
    assert_eq!(manifest.rows, 6);
}

#[test]
fn cut_seals_the_open_segment_and_capture_continues() {
    let root = temp("cut");
    let mut session = open(&root, limits(4 * 1024 * 1024, Duration::from_secs(3600)));
    session.push("[100,0]", &rows("before")).unwrap();
    session.poll(Instant::now()).unwrap();
    session.cut().unwrap();
    let dir = root.join("run1").join("server-server");
    assert!(dir.join("000001.seg").exists());
    session.push("[100,50]", &rows("after")).unwrap();
    session.poll(Instant::now()).unwrap();
    assert!(dir.join("000002.open").exists());
    let manifest = session.seal(0, 1).unwrap();
    assert_eq!(manifest.segments.len(), 2);
    assert_eq!(manifest.rows, 2);
}

#[test]
fn age_rotation_seals_an_open_segment() {
    let root = temp("age");
    let mut session = open(&root, limits(4 * 1024 * 1024, Duration::ZERO));
    session.push("[1,2,3,4]", &rows("age")).unwrap();
    session.poll(Instant::now()).unwrap();
    let dir = root.join("run1").join("server-server");
    assert!(dir.join("000001.seg").exists());
    let manifest = session.seal(0, 1).unwrap();
    assert_eq!(manifest.rows, 1);
}

#[test]
fn poll_syncs_data_when_the_interval_elapses() {
    let root = temp("sync");
    let mut session = open(&root, Limits {
        max_bytes: 4 * 1024 * 1024,
        max_age: Duration::from_secs(3600),
        block_age: Duration::ZERO,
        sync_age: Duration::ZERO,
    });
    session.push("[1,2,3,4]", &rows("sync")).unwrap();
    session.poll(Instant::now()).unwrap();
    assert!(root.join("run1").join("server-server").join("000001.open").exists());
    session.seal(0, 1).unwrap();
}

#[test]
fn truncated_open_recovers_the_valid_block() {
    let root = temp("recover");
    let dir = root.join("run1").join("server-server");
    {
        let mut session = open(&root, limits(4 * 1024 * 1024, Duration::from_secs(3600)));
        session.push("[8,9,10,11]", &rows("keep-me")).unwrap();
        session.poll(Instant::now()).unwrap();
    }
    let open_path = dir.join("000001.open");
    assert!(open_path.exists());
    let mut file = fs::OpenOptions::new().append(true).open(&open_path).unwrap();
    file.write_all(&[0xff; 24]).unwrap();
    let sealed = recover::recover_open(&open_path).unwrap();
    assert_eq!(sealed.extension().unwrap(), "seg");
    let bytes = fs::read(&sealed).unwrap();
    let flags = u32::from_le_bytes(bytes[bytes.len() - 4..].try_into().unwrap());
    assert_eq!(flags, 1);
    let text = first_plain(&sealed);
    assert!(text.contains("keep-me"));
    assert!(text.contains("15360.123"));
}

#[test]
fn a_deleted_segment_does_not_reuse_its_number() {
    let root = temp("segno");
    let mut session = open(&root, limits(4 * 1024 * 1024, Duration::from_secs(3600)));
    session.push("1", &rows("a")).unwrap();
    session.seal(0, 0).unwrap();
    let dir = root.join("run1").join("server-server");
    for entry in fs::read_dir(&dir).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().and_then(|ext| ext.to_str()) == Some("seg") {
            fs::remove_file(path).unwrap();
        }
    }
    let mut again = open(&root, limits(4 * 1024 * 1024, Duration::from_secs(3600)));
    again.push("2", &rows("b")).unwrap();
    again.seal(0, 0).unwrap();
    let names = fs::read_dir(&dir).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned()).filter(|name| name.ends_with(".seg")).collect::<Vec<_>>();
    assert_eq!(names, vec!["000002.seg".to_string()]);
}

#[test]
fn full_channel_reports_dropped_rows_without_waiting() {
    let (tx, _rx) = crossbeam_channel::bounded(1);
    let rows = rows("drop");
    super::enqueue(&tx, "[0,0,0,0]".into(), rows.clone()).unwrap();
    let started = Instant::now();
    let dropped = super::enqueue(&tx, "[0,0,0,0]".into(), rows).unwrap_err();
    assert!(started.elapsed() < Duration::from_millis(200));
    assert_eq!(dropped, 1);
}

#[test]
fn production_rotation_age_depends_on_role() {
    for (role, age) in [("client", 10), ("server", 60), ("hc", 60)] {
        let root = temp(role);
        let mut session = Session::open(&root, "run", "1", role, Limits::for_role(role)).unwrap();
        session.push("1", &rows("age")).unwrap();
        session.poll(Instant::now() + Duration::from_secs(1)).unwrap();
        let dir = root.join("run").join("1");
        session.poll(Instant::now() + Duration::from_secs(age - 1)).unwrap();
        assert!(dir.join("000001.open").exists(), "{role}");
        session.poll(Instant::now() + Duration::from_secs(age + 1)).unwrap();
        assert!(dir.join("000001.seg").exists(), "{role}");
    }
}
