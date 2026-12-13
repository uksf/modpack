use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

use flate2::read::GzDecoder;

fn temp() -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-midnight-{}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn chunk(year: u32, month: u32, day: u32, seconds: u32, millis: u32, id: &str) -> (String, String) {
    let stamp = format!("[{year}.0000,{month}.0000,{day}.0000,{seconds}.0000,{millis}.0000]");
    let rows = format!("[[\"#\",{year}.0000,{month}.0000,{day}.0000,{seconds}.0000,{millis}.0000],[0,\"{id}\",1]]");
    (stamp, rows)
}

fn utc_of(parts: &[&str], offset: i64) -> i64 {
    let stamp = match (parts[0], parts[1], parts[2], parts[3], parts[4]) {
        ("2026", "12", "11", "86399", "800") => 1_797_033_599_800,
        ("2026", "12", "12", "1", "0") => 1_797_033_601_000,
        ("2026", "12", "12", "2", "0") => 1_797_033_602_000,
        other => panic!("undecoded stamp {other:?}"),
    };
    stamp + offset
}

fn decoded_times(text: &str) -> Vec<i64> {
    let mut offset = 0_i64;
    let mut stamp = Vec::new();
    let mut times = Vec::new();
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("H\t") {
            offset = rest.split('\t').nth(5).and_then(|part| part.parse().ok()).unwrap_or(0);
        }
        if let Some(rest) = line.strip_prefix("S\t") {
            stamp = rest.split('\t').map(str::to_string).collect();
        }
        if line.starts_with("R\t") {
            let parts: Vec<&str> = stamp.iter().map(String::as_str).collect();
            times.push(utc_of(&parts, offset));
        }
    }
    times
}

fn prove(root: &Path) {
    super::clock::store(0, 0);
    unsafe {
        std::env::set_var("UKSF_TELEMETRY_DIR", root);
        std::env::set_var("UKSF_TELEMETRY_SERVER", "srv");
        std::env::set_var("UKSF_TELEMETRY_SLOT", "dedi");
        std::env::set_var("UKSF_TELEMETRY_LAUNCH", "launch-a");
    }
    let opened = super::telemetry_open(crate::raw::Raw("run-midnight".into()), super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
    assert_eq!(opened, "ok", "{opened}");
    for (year, month, day, seconds, millis, id) in [
        (2026, 12, 11, 86399, 800, "sample"),
        (2026, 12, 12, 1, 0, "event"),
        (2026, 12, 11, 86399, 800, "anchor"),
        (2026, 12, 12, 2, 0, "resumed"),
    ] {
        let (stamp, rows) = chunk(year, month, day, seconds, millis, id);
        assert_eq!(super::telemetry(crate::raw::Raw(stamp), crate::raw::Raw(rows)), "0", "{id}");
    }
    assert_eq!(super::telemetry_seal(), "ok");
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
fn the_public_writer_keeps_each_dated_utc_time_across_midnight() {
    if let Ok(dir) = std::env::var("UKSF_MIDNIGHT_PROOF") {
        prove(Path::new(&dir));
        std::process::exit(0);
    }
    let root = temp();
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .arg("the_public_writer_keeps_each_dated_utc_time_across_midnight")
        .env("UKSF_MIDNIGHT_PROOF", &root)
        .output()
        .unwrap();
    assert!(output.status.success(), "public writer failed: {}", String::from_utf8_lossy(&output.stderr));
    let path = root.join("v3").join("srv").join("dedi").join("launch-a").join("run-midnight").join("1").join("000001.seg.gz");
    let bytes = fs::read(&path).unwrap_or_else(|error| panic!("missing segment {}: {error}", path.display()));
    let mut text = String::new();
    GzDecoder::new(bytes.as_slice()).read_to_string(&mut text).unwrap();
    assert_eq!(
        decoded_times(&text),
        vec![1_797_033_599_800, 1_797_033_601_000, 1_797_033_599_800, 1_797_033_602_000],
        "{text}"
    );
}
