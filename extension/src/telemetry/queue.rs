use std::fs;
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
    Acked { receipt: String },
    Auth { status: u16 },
    Retry { error: String },
}

pub fn list_jobs(slot_dir: &Path, launch: &str, producer_dir: &Path) -> Vec<Job> {
    let mut jobs = Vec::new();
    push_dir(&mut jobs, producer_dir);
    let current = slot_dir.join(launch);
    let current_mtime = fs::metadata(&current).and_then(|meta| meta.modified()).unwrap_or_else(|_| SystemTime::now());
    let Ok(entries) = fs::read_dir(slot_dir) else { return finish(jobs) };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name == launch || !entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
            continue;
        }
        let modified = entry.metadata().and_then(|meta| meta.modified()).unwrap_or(UNIX_EPOCH);
        if modified > current_mtime {
            continue;
        }
        walk_launch(&mut jobs, &entry.path());
    }
    finish(jobs)
}

fn finish(mut jobs: Vec<Job>) -> Vec<Job> {
    jobs.sort_by(|left, right| left.modified.cmp(&right.modified).then_with(|| left.path.cmp(&right.path)));
    jobs
}

fn walk_launch(jobs: &mut Vec<Job>, launch_dir: &Path) {
    let Ok(runs) = fs::read_dir(launch_dir) else { return };
    for run in runs.flatten() {
        if !run.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
            continue;
        }
        let Ok(producers) = fs::read_dir(run.path()) else { continue };
        for producer in producers.flatten() {
            if producer.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
                push_dir(jobs, &producer.path());
            }
        }
    }
}

fn push_dir(jobs: &mut Vec<Job>, dir: &Path) {
    let Some(producer_id) = dir.file_name().and_then(|name| name.to_str()).map(str::to_string) else { return };
    if !producer_id::integer_dir_name(&producer_id) {
        return;
    }
    let Some(run_id) = dir.parent().and_then(|path| path.file_name()).and_then(|name| name.to_str()) else { return };
    if !parse::safe_id(run_id) {
        return;
    }
    let Ok(files) = fs::read_dir(dir) else { return };
    for file in files.flatten() {
        let name = file.file_name().to_string_lossy().into_owned();
        let Some(seg_no) = segment_number(&name) else { continue };
        let modified = file.metadata().and_then(|meta| meta.modified()).unwrap_or(UNIX_EPOCH);
        jobs.push(Job {
            path: file.path(),
            run_id: run_id.to_string(),
            producer_id: producer_id.clone(),
            seg_no,
            modified,
        });
    }
}

fn segment_number(name: &str) -> Option<u32> {
    let stem = name.strip_suffix(".seg.gz")?;
    if stem.len() == 6 && stem.bytes().all(|byte| byte.is_ascii_digit()) { stem.parse().ok() } else { None }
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
    if reply.status == 200 && receipt_matches(job, &sha, &reply.body) {
        return match fs::remove_file(&job.path) {
            Ok(()) => Outcome::Acked { receipt: reply.body },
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
