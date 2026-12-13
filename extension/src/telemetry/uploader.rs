use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

#[cfg(test)]
use super::identity::Slot;
use super::queue::{self, Outcome};
use super::retain;
use super::spool_types;

const BACKOFF: [Duration; 5] = [Duration::from_secs(2), Duration::from_secs(5), Duration::from_secs(10), Duration::from_secs(30), Duration::from_secs(60)];

struct Hold {
    until: Instant,
    step: usize,
    reason: String,
}

pub enum Tick {
    Progress,
    Waiting(Instant),
    Idle,
}

pub struct Uploader {
    pub root: PathBuf,
    pub base_url: String,
    pub role: String,
    pub token: String,
    pub server: String,
    pub slot: String,
    pub launch: String,
    pub backoff_index: usize,
    pub not_before: Instant,
    pub pending: u64,
    acknowledged: u64,
    last_error: String,
    pub auth_failed: bool,
    pub receipt: String,
    rejected: HashMap<PathBuf, Instant>,
    holds: HashMap<PathBuf, Hold>,
    missing: HashSet<PathBuf>,
}

impl Uploader {
    pub fn production(root: PathBuf) -> Self {
        Self {
            root,
            base_url: String::new(),
            role: "server".to_string(),
            token: String::new(),
            server: String::new(),
            slot: String::new(),
            launch: String::new(),
            backoff_index: 0,
            not_before: Instant::now().checked_sub(Duration::from_secs(1)).unwrap_or_else(Instant::now),
            pending: 0,
            acknowledged: 0,
            last_error: String::new(),
            auth_failed: false,
            receipt: String::new(),
            rejected: HashMap::new(),
            holds: HashMap::new(),
            missing: HashSet::new(),
        }
    }

    #[cfg(test)]
    pub fn configure(&mut self, role: &str, base_url: &str, token: &str) {
        self.role = role.to_string();
        self.base_url = base_url.trim_end_matches('/').to_string();
        self.token = token.trim().to_string();
    }

    #[cfg(test)]
    pub fn place(&mut self, root: &Path, slot: &Slot, _run: &str, _producer: &str) {
        self.root = root.to_path_buf();
        self.server = slot.server.clone();
        self.slot = slot.slot.clone();
        self.launch = slot.launch.clone();
    }

    pub fn last_error(&self) -> &str {
        &self.last_error
    }

    #[cfg(test)]
    pub fn acknowledged(&self) -> u64 {
        self.acknowledged
    }

    #[cfg(test)]
    pub fn delivery(&self) -> &str {
        &self.receipt
    }

    pub fn tick(&mut self, now: Instant) -> Tick {
        self.retain();
        if self.slot.is_empty() || self.launch.is_empty() {
            self.pending = 0;
            return Tick::Idle;
        }
        let slot_dir = self.root.join("v3").join(&self.server).join(&self.slot);
        let listed = if slot_dir.is_file() {
            Err(std::io::Error::other("slot path is not a directory"))
        } else if self.role == "client" {
            queue::list_jobs(&slot_dir)
        } else {
            queue::list_launch(&slot_dir.join(&self.launch))
        };
        let jobs = match listed {
            Ok(jobs) => jobs,
            Err(error) => {
                self.last_error = clip(&error.to_string());
                return Tick::Waiting(now + Duration::from_secs(2));
            }
        };
        self.forget_left(&jobs);
        self.pending = jobs.len() as u64;
        if self.base_url.is_empty() {
            self.last_error = "no base url".to_string();
            return Tick::Idle;
        }
        let mut acted = false;
        let mut waiting: Option<Instant> = None;
        for job in jobs {
            if let Some(hold) = self.holds.get(&job.path) && hold.until > now {
                waiting = Some(waiting.map_or(hold.until, |until| until.min(hold.until)));
                continue;
            }
            let Some(dir) = job.path.parent() else { continue };
            let token = if self.role == "client" {
                if self.rejected.get(dir).is_some_and(|until| *until > now) {
                    self.last_error = "producer token rejected".to_string();
                    self.auth_failed = true;
                    continue;
                }
                match super::credential::read(dir) {
                    Ok(token) => {
                        self.missing.remove(dir);
                        Some(token)
                    }
                    Err(_) => {
                        self.missing.insert(dir.to_path_buf());
                        self.last_error = "missing producer token".to_string();
                        continue;
                    }
                }
            } else {
                None
            };
            match queue::send(&self.base_url, &job, token.as_deref()) {
                Outcome::Acked { receipt, sha } => {
                    self.holds.remove(&job.path);
                    if let Some(parent) = job.path.parent() {
                        self.rejected.remove(parent);
                    }
                    super::delivery::note(&job.run_id, &job.producer_id, job.seg_no, &sha, &receipt);
                    self.receipt = receipt;
                    self.finish_ack();
                    acted = true;
                }
                Outcome::Auth { status } => {
                    self.auth_failed = true;
                    self.last_error = format!("http {status}");
                    if let Some(parent) = job.path.parent() {
                        self.rejected.insert(parent.to_path_buf(), now + Duration::from_secs(60));
                    }
                    acted = true;
                }
                Outcome::Conflict => {
                    self.arm_file(&job.path, now, "http 409");
                    acted = true;
                }
                Outcome::Retry { error } => {
                    self.arm_file(&job.path, now, &error);
                    acted = true;
                }
            }
        }
        self.publish_error();
        if acted {
            Tick::Progress
        } else if let Some(until) = waiting {
            Tick::Waiting(until)
        } else {
            Tick::Idle
        }
    }

    fn forget_left(&mut self, jobs: &[queue::Job]) {
        let live: std::collections::HashSet<_> = jobs.iter().map(|job| job.path.clone()).collect();
        self.holds.retain(|path, _| live.contains(path));
        let parents: HashSet<_> = jobs.iter().filter_map(|job| job.path.parent().map(|parent| parent.to_path_buf())).collect();
        self.missing.retain(|dir| parents.contains(dir));
    }

    fn publish_error(&mut self) {
        if let Some(reason) = self.holds.values().find(|hold| !hold.reason.is_empty()).map(|hold| hold.reason.clone()) {
            self.last_error = reason;
            return;
        }
        if !self.missing.is_empty() {
            self.last_error = "missing producer token".to_string();
            return;
        }
        if self.rejected.is_empty() {
            self.last_error.clear();
            self.auth_failed = false;
        }
    }

    fn retain(&self) {
        if self.server.is_empty() || self.slot.is_empty() {
            return;
        }
        let slot_dir = self.root.join("v3").join(&self.server).join(&self.slot);
        if self.role != "client" && self.launch.is_empty() {
            return;
        }
        let scope = if self.role == "client" { slot_dir } else { slot_dir.join(&self.launch) };
        let _ = retain::pass(&self.root, &scope, spool_types::role_cap(&self.role), SystemTime::now());
    }

    fn finish_ack(&mut self) {
        self.acknowledged += 1;
        self.pending = self.pending.saturating_sub(1);
        self.backoff_index = 0;
        self.not_before = Instant::now();
    }

    fn arm_file(&mut self, path: &Path, now: Instant, reason: &str) {
        let step = self.holds.get(path).map(|hold| hold.step).unwrap_or(0);
        let delay = BACKOFF[step.min(BACKOFF.len() - 1)];
        let next = if step + 1 < BACKOFF.len() { step + 1 } else { step };
        let reason = clip(reason);
        self.last_error = reason.clone();
        self.holds.insert(path.to_path_buf(), Hold { until: now + delay, step: next, reason });
    }
}

pub fn slot_missing_token(root: &Path, server: &str, slot: &str) -> bool {
    if server.is_empty() || slot.is_empty() {
        return false;
    }
    let slot_dir = root.join("v3").join(server).join(slot);
    let Ok(jobs) = queue::list_jobs(&slot_dir) else { return false };
    jobs.iter().any(|job| job.path.parent().is_some_and(|dir| super::credential::read(dir).is_err()))
}

pub fn token_label(role: &str, token: &str, auth_failed: bool) -> &'static str {
    if auth_failed {
        return "tokenRejected";
    }
    if role != "client" {
        return "none";
    }
    if token.is_empty() { "missing" } else { "ready" }
}

fn clip(error: &str) -> String {
    error.chars().filter(|ch| *ch != '\n' && *ch != '\r').take(160).collect()
}
