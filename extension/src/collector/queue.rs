use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::format;
use super::parse;

pub struct Job {
    pub path: PathBuf,
    pub run_id: String,
    pub producer_id: String,
    pub seg_no: Option<u32>,
    pub modified: SystemTime,
}

pub enum Outcome {
    Acked,
    Quarantined,
    Auth { status: u16 },
    Retry { error: String },
}

pub fn producer_dirs(root: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let Ok(runs) = fs::read_dir(root) else { return dirs };
    for run in runs.flatten() {
        let run_id = run.file_name().to_string_lossy().into_owned();
        if !parse::safe_id(&run_id) || run_id == "quarantine" || !is_dir(&run) {
            continue;
        }
        let Ok(producers) = fs::read_dir(run.path()) else { continue };
        for producer in producers.flatten() {
            if super::producer_id::integer_dir_name(&producer.file_name().to_string_lossy()) && is_dir(&producer) {
                dirs.push(producer.path());
            }
        }
    }
    dirs
}

pub fn list_jobs(root: &Path) -> Vec<Job> {
    let mut jobs = Vec::new();
    let Ok(runs) = fs::read_dir(root) else {
        return jobs;
    };
    for run in runs.flatten() {
        let run_id = run.file_name().to_string_lossy().into_owned();
        if run_id == "quarantine" || !parse::safe_id(&run_id) || !is_dir(&run) {
            continue;
        }
        let Ok(producers) = fs::read_dir(run.path()) else {
            continue;
        };
        for producer in producers.flatten() {
            let producer_id = producer.file_name().to_string_lossy().into_owned();
            if !super::producer_id::integer_dir_name(&producer_id) || !is_dir(&producer) {
                continue;
            }
            push_files(&mut jobs, &producer, &run_id, &producer_id);
        }
    }
    jobs.sort_by(|left, right| left.modified.cmp(&right.modified).then_with(|| left.path.cmp(&right.path)));
    jobs
}

fn push_files(jobs: &mut Vec<Job>, producer: &fs::DirEntry, run_id: &str, producer_id: &str) {
    let Ok(files) = fs::read_dir(producer.path()) else {
        return;
    };
    for file in files.flatten() {
        let name = file.file_name().to_string_lossy().into_owned();
        let seg_no = segment_number(&name);
        if seg_no.is_none() && name != "manifest.json" {
            continue;
        }
        let modified = file.metadata().and_then(|meta| meta.modified()).unwrap_or(UNIX_EPOCH);
        jobs.push(Job {
            path: file.path(),
            run_id: run_id.to_string(),
            producer_id: producer_id.to_string(),
            seg_no,
            modified,
        });
    }
}

fn is_dir(entry: &fs::DirEntry) -> bool {
    entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false)
}

fn segment_number(name: &str) -> Option<u32> {
    let stem = name.strip_suffix(".seg")?;
    if stem.len() == 6 && stem.bytes().all(|byte| byte.is_ascii_digit()) { stem.parse().ok() } else { None }
}

pub fn ready(job: &Job, settle: Duration) -> bool {
    if job.seg_no.is_some() || settle.is_zero() {
        return true;
    }
    job.modified.elapsed().unwrap_or(settle) >= settle
}

pub fn endpoint(base: &str, job: &Job) -> String {
    let base = base.trim_end_matches('/');
    match job.seg_no {
        Some(seg) => format!("{base}/collector/runs/{}/producers/{}/segments/{seg}", job.run_id, job.producer_id),
        None => format!("{base}/collector/runs/{}/producers/{}/manifest", job.run_id, job.producer_id),
    }
}

pub fn send(base: &str, root: &Path, job: &Job, bearer: Option<&str>) -> Outcome {
    let bytes = match fs::read(&job.path) {
        Ok(bytes) => bytes,
        Err(error) => {
            return Outcome::Retry { error: format!("read failed: {error}") };
        }
    };
    let sha = format::hex(&format::sha256(&bytes));
    let reply = match put(&endpoint(base, job), &bytes, &sha, bearer) {
        Ok(reply) => reply,
        Err(error) => return Outcome::Retry { error },
    };
    if reply.status == 401 || reply.status == 403 {
        return Outcome::Auth { status: reply.status };
    }
    if reply.status == 409 && identity_conflict(&reply.body) {
        return quarantine(root, job);
    }
    if (200..300).contains(&reply.status) && receipt_matches(job, &sha, &reply.body) {
        return match fs::remove_file(&job.path) {
            Ok(()) => Outcome::Acked,
            Err(error) => Outcome::Retry { error: format!("delete failed: {error}") },
        };
    }
    if (200..300).contains(&reply.status) {
        return Outcome::Retry { error: "receipt mismatch".into() };
    }
    Outcome::Retry { error: format!("http {}", reply.status) }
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
    let status = response.status();
    let body = response.into_string().unwrap_or_default();
    Ok(Reply { status, body })
}

fn identity_conflict(body: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else {
        return false;
    };
    value.get("error").and_then(serde_json::Value::as_str) == Some("identityConflict")
}

fn producer_matches(sent: &str, value: Option<&serde_json::Value>) -> bool {
    let Some(item) = value else {
        return false;
    };
    if item.as_str() == Some(sent) {
        return true;
    }
    match (item.as_i64(), sent.parse::<i64>().ok()) {
        (Some(got), Some(expected)) => got == expected,
        _ => false,
    }
}

fn receipt_matches(job: &Job, sha: &str, body: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else {
        return false;
    };
    if value.get("runId").and_then(serde_json::Value::as_str) != Some(job.run_id.as_str()) {
        return false;
    }
    if !producer_matches(&job.producer_id, value.get("producerId")) {
        return false;
    }
    let Some(seg_value) = value.get("segNo") else {
        return false;
    };
    let seg_ok = match job.seg_no {
        None => seg_value.is_null(),
        Some(seg) => seg_value.as_i64() == Some(i64::from(seg)),
    };
    seg_ok && value.get("sha256").and_then(serde_json::Value::as_str) == Some(sha) && matches!(value.get("receipt").and_then(serde_json::Value::as_str), Some("committed" | "duplicate"))
}

fn quarantine(root: &Path, job: &Job) -> Outcome {
    let dir = root.join("quarantine");
    if let Err(error) = fs::create_dir_all(&dir) {
        return Outcome::Retry {
            error: format!("quarantine failed: {error}"),
        };
    }
    let name = job.path.file_name().unwrap_or_default().to_string_lossy();
    let prefix = format!("{}_{}", job.run_id, job.producer_id);
    let mut dest = dir.join(format!("{prefix}_{name}"));
    let mut index = 1_u32;
    while dest.exists() {
        dest = dir.join(format!("{prefix}_{index}_{name}"));
        index += 1;
    }
    match fs::rename(&job.path, &dest) {
        Ok(()) => Outcome::Quarantined,
        Err(error) => Outcome::Retry {
            error: format!("quarantine failed: {error}"),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job(producer: &str) -> Job {
        Job {
            path: PathBuf::from("000001.seg"),
            run_id: "run1".to_string(),
            producer_id: producer.to_string(),
            seg_no: Some(1),
            modified: UNIX_EPOCH,
        }
    }

    #[test]
    fn receipt_accepts_the_sent_producer_as_text_or_number() {
        let text = r#"{"runId":"run1","producerId":"server-server","segNo":1,"sha256":"ab","receipt":"committed"}"#;
        assert!(receipt_matches(&job("server-server"), "ab", text));
        let other = r#"{"runId":"run1","producerId":"other","segNo":1,"sha256":"ab","receipt":"committed"}"#;
        assert!(!receipt_matches(&job("server-server"), "ab", other));
        let number = r#"{"runId":"run1","producerId":7,"segNo":1,"sha256":"ab","receipt":"committed"}"#;
        assert!(receipt_matches(&job("7"), "ab", number));
        assert!(!receipt_matches(&job("8"), "ab", number));
    }
}
