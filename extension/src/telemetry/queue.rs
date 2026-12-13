use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::format;
use super::parse;
use super::producer_id;

pub struct Job {
    pub path: PathBuf,
    pub run_id: String,
    pub producer_id: String,
    pub seg_no: u32,
    pub modified: SystemTime,
}

pub enum Outcome {
    Acked { receipt: String, sha: String },
    Auth { status: u16 },
    Conflict,
    Retry { error: String },
}

pub fn list_jobs(slot_dir: &Path) -> io::Result<Vec<Job>> {
    let mut jobs = Vec::new();
    if super::disk::absent(slot_dir)? {
        return Ok(jobs);
    }
    for entry in fs::read_dir(slot_dir)? {
        let entry = entry?;
        if kind_dir(&entry)? {
            walk_launch(&mut jobs, &entry.path())?;
        }
    }
    sort_jobs(&mut jobs);
    Ok(jobs)
}

pub fn list_launch(launch_dir: &Path) -> io::Result<Vec<Job>> {
    let mut jobs = Vec::new();
    if super::disk::absent(launch_dir)? {
        return Ok(jobs);
    }
    walk_launch(&mut jobs, launch_dir)?;
    sort_jobs(&mut jobs);
    Ok(jobs)
}

fn sort_jobs(jobs: &mut [Job]) {
    jobs.sort_by(|left, right| left.modified.cmp(&right.modified).then_with(|| left.path.cmp(&right.path)));
}

fn walk_launch(jobs: &mut Vec<Job>, launch_dir: &Path) -> io::Result<()> {
    for run in fs::read_dir(launch_dir)? {
        let run = run?;
        if !kind_dir(&run)? {
            continue;
        }
        for producer in fs::read_dir(run.path())? {
            let producer = producer?;
            if kind_dir(&producer)? {
                push_dir(jobs, &producer.path())?;
            }
        }
    }
    Ok(())
}

fn push_dir(jobs: &mut Vec<Job>, dir: &Path) -> io::Result<()> {
    let Some(producer_id) = dir.file_name().and_then(|name| name.to_str()).map(str::to_string) else { return Ok(()) };
    if !producer_id::integer_dir_name(&producer_id) {
        return Ok(());
    }
    let Some(run_id) = dir.parent().and_then(|path| path.file_name()).and_then(|name| name.to_str()) else { return Ok(()) };
    if !parse::safe_id(run_id) {
        return Ok(());
    }
    for file in fs::read_dir(dir)? {
        let file = file?;
        let name = file.file_name().to_string_lossy().into_owned();
        let Some(seg_no) = segment_number(&name) else { continue };
        let modified = match file.metadata() {
            Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH),
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        jobs.push(Job {
            path: file.path(),
            run_id: run_id.to_string(),
            producer_id: producer_id.clone(),
            seg_no,
            modified,
        });
    }
    Ok(())
}

fn kind_dir(entry: &fs::DirEntry) -> io::Result<bool> {
    match entry.file_type() {
        Ok(kind) => Ok(kind.is_dir()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

fn segment_number(name: &str) -> Option<u32> {
    super::segno::parse_sealed_name(name)
}

pub fn endpoint(base: &str, job: &Job) -> String {
    let base = base.trim_end_matches('/');
    format!("{base}/telemetry/runs/{}/producers/{}/segments/{}", job.run_id, job.producer_id, job.seg_no)
}

pub fn send(base: &str, job: &Job, bearer: Option<&str>) -> Outcome {
    let bytes = match fs::read(&job.path) {
        Ok(bytes) => bytes,
        Err(error) => return Outcome::Retry { error: format!("read failed: {error}") },
    };
    let sha = format::hex(&format::sha256(&bytes));
    let reply = match put(&endpoint(base, job), &bytes, &sha, bearer) {
        Ok(reply) => reply,
        Err(error) => return Outcome::Retry { error },
    };
    if reply.status == 401 || reply.status == 403 {
        return Outcome::Auth { status: reply.status };
    }
    if reply.status == 409 {
        return Outcome::Conflict;
    }
    if reply.status == 200 && receipt_matches(job, &sha, &reply.body) {
        let receipt = structured_receipt(job, &sha, &reply.body);
        if receipt.is_empty() {
            return Outcome::Retry { error: "receipt mismatch".into() };
        }
        return match fs::remove_file(&job.path) {
            Ok(()) => Outcome::Acked { receipt, sha },
            Err(error) => Outcome::Retry { error: format!("delete failed: {error}") },
        };
    }
    Outcome::Retry { error: if reply.status == 200 { "receipt mismatch".into() } else { format!("http {}", reply.status) } }
}

struct Reply {
    status: u16,
    body: String,
}

fn put(url: &str, bytes: &[u8], sha: &str, bearer: Option<&str>) -> Result<Reply, String> {
    let mut request = ureq::put(url).timeout(Duration::from_secs(30)).set("Content-Type", "application/octet-stream").set("X-Uksf-Sha256", sha);
    if let Some(token) = bearer {
        request = request.set("Authorization", &format!("Bearer {token}"));
    }
    let response = match request.send_bytes(bytes) {
        Ok(response) => response,
        Err(ureq::Error::Status(_, response)) => response,
        Err(error) => return Err(error.to_string()),
    };
    Ok(Reply { status: response.status(), body: response.into_string().unwrap_or_default() })
}

fn receipt_matches(job: &Job, sha: &str, body: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else { return false };
    let status = value.get("status").and_then(serde_json::Value::as_str);
    if !matches!(status, Some("committed" | "duplicate")) {
        return false;
    }
    if value.get("sha256").and_then(serde_json::Value::as_str) != Some(sha) {
        return false;
    }
    if value.get("run").and_then(serde_json::Value::as_str) != Some(job.run_id.as_str()) {
        return false;
    }
    if !producer_matches(&job.producer_id, value.get("producer")) {
        return false;
    }
    value.get("segNo").and_then(serde_json::Value::as_i64) == Some(i64::from(job.seg_no))
}

fn structured_receipt(job: &Job, sha: &str, body: &str) -> String {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else { return String::new() };
    let Some(status) = value.get("status").and_then(serde_json::Value::as_str) else { return String::new() };
    if !matches!(status, "committed" | "duplicate") || !sqf_token(status) || !sqf_token(sha) || !sqf_token(&job.run_id) || !sqf_token(&job.producer_id) {
        return String::new();
    }
    format!("[\"{status}\",\"{sha}\",\"{}\",\"{}\",{}]", job.run_id, job.producer_id, job.seg_no)
}

fn sqf_token(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn producer_matches(sent: &str, value: Option<&serde_json::Value>) -> bool {
    let Some(item) = value else { return false };
    if item.as_str() == Some(sent) {
        return true;
    }
    match (item.as_i64(), sent.parse::<i64>().ok()) {
        (Some(got), Some(expected)) => got == expected,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job() -> Job {
        Job {
            path: PathBuf::from("000001.seg.gz"),
            run_id: "run1".to_string(),
            producer_id: "7".to_string(),
            seg_no: 1,
            modified: UNIX_EPOCH,
        }
    }

    #[test]
    fn receipt_requires_a_matching_hash_and_status() {
        let sha = "ab";
        let ok = r#"{"status":"committed","sha256":"ab","run":"run1","producer":7,"segNo":1}"#;
        assert!(receipt_matches(&job(), sha, ok));
        let dup = r#"{"status":"duplicate","sha256":"ab","run":"run1","producer":"7","segNo":1}"#;
        assert!(receipt_matches(&job(), sha, dup));
        let wrong = r#"{"status":"committed","sha256":"ff","run":"run1","producer":7,"segNo":1}"#;
        assert!(!receipt_matches(&job(), sha, wrong));
        let old = r#"{"receipt":"committed","sha256":"ab","runId":"run1","producerId":7,"segNo":1}"#;
        assert!(!receipt_matches(&job(), sha, old));
    }
}
