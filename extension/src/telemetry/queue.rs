use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::format;

#[derive(Clone)]
pub struct Job {
    pub path: PathBuf,
    pub run_id: String,
    pub producer_id: String,
    pub seg_no: u32,
    pub modified: SystemTime,
}

pub enum Outcome {
    Acked { receipt: String },
    Auth { status: u16 },
    Conflict,
    Retry { error: String },
}

pub struct Payload {
    pub bytes: Vec<u8>,
    pub sha: String,
}

pub fn list_jobs(base: &Path) -> io::Result<Vec<Job>> {
    let mut jobs = Vec::new();
    for dir in super::layout::producers(base)? {
        if let Err(error) = push_dir(&mut jobs, &dir) {
            super::layout::skipped(&dir, &error);
        }
    }
    jobs.sort_by(|left, right| left.modified.cmp(&right.modified).then_with(|| left.path.cmp(&right.path)));
    Ok(jobs)
}

fn push_dir(jobs: &mut Vec<Job>, dir: &Path) -> io::Result<()> {
    let Some(producer_id) = dir.file_name().and_then(|name| name.to_str()).map(str::to_string) else { return Ok(()) };
    let Some(run_id) = dir.parent().and_then(|path| path.file_name()).and_then(|name| name.to_str()).map(str::to_string) else { return Ok(()) };
    for file in super::layout::files(dir)? {
        let name = file.file_name().to_string_lossy().into_owned();
        let Some(seg_no) = super::segno::parse_sealed_name(&name) else { continue };
        let modified = match file.metadata() {
            Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH),
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        jobs.push(Job { path: file.path(), run_id: run_id.clone(), producer_id: producer_id.clone(), seg_no, modified });
    }
    Ok(())
}

pub fn read(job: &Job) -> io::Result<Payload> {
    let bytes = fs::read(&job.path)?;
    let sha = format::hex(&format::sha256(&bytes));
    Ok(Payload { bytes, sha })
}

pub fn remove_if_same(path: &Path, sha: &str) -> io::Result<()> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    if format::hex(&format::sha256(&bytes)) != sha {
        return Ok(());
    }
    fs::remove_file(path)?;
    super::disk::usage_changed(path);
    Ok(())
}

pub fn endpoint(base: &str, job: &Job) -> String {
    let base = base.trim_end_matches('/');
    format!("{base}/telemetry/runs/{}/producers/{}/segments/{}", job.run_id, job.producer_id, job.seg_no)
}

pub fn deliver(base: &str, job: &Job, payload: &Payload, bearer: Option<&str>) -> Outcome {
    let reply = match put(&endpoint(base, job), &payload.bytes, &payload.sha, bearer) {
        Ok(reply) => reply,
        Err(error) => return Outcome::Retry { error },
    };
    if reply.status == 401 || reply.status == 403 {
        return Outcome::Auth { status: reply.status };
    }
    if reply.status == 409 {
        return Outcome::Conflict;
    }
    if reply.status == 200 && receipt_matches(job, &payload.sha, &reply.body) {
        let receipt = structured_receipt(job, &payload.sha, &reply.body);
        if !receipt.is_empty() {
            return Outcome::Acked { receipt };
        }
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
