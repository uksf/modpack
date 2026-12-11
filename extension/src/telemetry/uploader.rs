use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

use super::identity::Slot;
use super::queue::{self, Outcome};
use super::retain;
use super::spool_types;

const BACKOFF: [Duration; 5] = [Duration::from_secs(2), Duration::from_secs(5), Duration::from_secs(10), Duration::from_secs(30), Duration::from_secs(60)];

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
    pub producer_dir: PathBuf,
    pub backoff_index: usize,
    pub not_before: Instant,
    pub pending: u64,
    acknowledged: u64,
    last_error: String,
    pub auth_failed: bool,
    pub receipt: String,
    rejected: HashMap<PathBuf, Instant>,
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
            producer_dir: PathBuf::new(),
            backoff_index: 0,
            not_before: Instant::now().checked_sub(Duration::from_secs(1)).unwrap_or_else(Instant::now),
            pending: 0,
            acknowledged: 0,
            last_error: String::new(),
            auth_failed: false,
            receipt: String::new(),
            rejected: HashMap::new(),
        }
    }

    #[cfg(test)]
    pub fn configure(&mut self, role: &str, base_url: &str, token: &str) {
        self.role = role.to_string();
        self.base_url = base_url.trim_end_matches('/').to_string();
        self.token = token.trim().to_string();
    }

    #[cfg(test)]
    pub fn place(&mut self, root: &Path, slot: &Slot, run: &str, producer: &str) {
        self.root = root.to_path_buf();
        self.server = slot.server.clone();
        self.slot = slot.slot.clone();
        self.launch = slot.launch.clone();
        self.producer_dir = super::identity::producer_dir(root, slot, run, producer);
    }

    #[cfg(test)]
    pub fn token_state(&self) -> &'static str {
        token_label(&self.role, &self.token, self.auth_failed)
    }

    pub fn last_error(&self) -> &str {
        &self.last_error
    }

    #[cfg(test)]
    pub fn acknowledged(&self) -> u64 {
        self.acknowledged
    }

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
        let jobs = queue::list_jobs(&slot_dir, &self.launch, &self.producer_dir);
        self.pending = jobs.len() as u64;
        if now < self.not_before {
            return Tick::Waiting(self.not_before);
        }
        if self.base_url.is_empty() {
            self.last_error = "no base url".to_string();
            return Tick::Idle;
        }
        let mut selected = None;
        for job in jobs {
            let Some(dir) = job.path.parent() else { continue };
            if self.role == "client" {
                if self.rejected.get(dir).is_some_and(|until| *until > now) {
                    self.last_error = "producer token rejected".to_string();
                    self.auth_failed = true;
                    continue;
                }
                match super::credential::read(dir) {
                    Ok(token) => {
                        selected = Some((job, Some(token)));
                        break;
                    }
                    Err(_) => {
                        self.last_error = "missing producer token".to_string();
                        continue;
                    }
                }
            }
            selected = Some((job, None));
            break;
        }
        let Some((job, token)) = selected else { return Tick::Idle };
        match queue::send(&self.base_url, &job, token.as_deref()) {
            Outcome::Acked { receipt } => {
                if let Some(dir) = job.path.parent() {
                    self.rejected.remove(dir);
                }
                self.receipt = receipt;
                self.finish_ack(now)
            }
            Outcome::Auth { status } => {
                self.auth_failed = true;
                self.last_error = format!("http {status}");
                if let Some(dir) = job.path.parent() {
                    self.rejected.insert(dir.to_path_buf(), now + Duration::from_secs(60));
                }
                Tick::Progress
            }
            Outcome::Retry { error } => {
                self.last_error = clip(&error);
                self.arm_backoff(now)
            }
        }
    }

    fn retain(&self) {
        if self.server.is_empty() || self.slot.is_empty() {
            return;
        }
        let slot_dir = self.root.join("v3").join(&self.server).join(&self.slot);
        let _ = retain::pass(&self.root, &slot_dir, spool_types::role_cap(&self.role), SystemTime::now());
    }

    fn finish_ack(&mut self, now: Instant) -> Tick {
        self.acknowledged += 1;
        self.pending = self.pending.saturating_sub(1);
        if self.rejected.is_empty() {
            self.last_error.clear();
            self.auth_failed = false;
        }
        self.backoff_index = 0;
        self.not_before = now;
        Tick::Progress
    }

    fn arm_backoff(&mut self, now: Instant) -> Tick {
        let delay = BACKOFF[self.backoff_index.min(BACKOFF.len() - 1)];
        if self.backoff_index + 1 < BACKOFF.len() {
            self.backoff_index += 1;
        }
        self.not_before = now + delay;
        Tick::Waiting(self.not_before)
    }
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
