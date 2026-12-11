use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use super::queue::{self, Outcome};
use super::recover::{self, DirLock};

const BACKOFF: [Duration; 5] = [Duration::from_secs(2), Duration::from_secs(5), Duration::from_secs(10), Duration::from_secs(30), Duration::from_secs(60)];

static EPOCH: AtomicU64 = AtomicU64::new(1);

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
    pub backoff_index: usize,
    pub not_before: Instant,
    manifest_settle: Duration,
    pub pending: u64,
    acknowledged: u64,
    last_error: String,
    pub auth_failed: bool,
    pub scan_epoch: Option<u64>,
    rejected: HashMap<PathBuf, Instant>,
}

impl Uploader {
    fn new(root: PathBuf, settle: Duration) -> Self {
        Self {
            root,
            base_url: String::new(),
            role: "server".to_string(),
            token: String::new(),
            backoff_index: 0,
            not_before: Instant::now().checked_sub(Duration::from_secs(1)).unwrap_or_else(Instant::now),
            manifest_settle: settle,
            pending: 0,
            acknowledged: 0,
            last_error: String::new(),
            auth_failed: false,
            scan_epoch: None,
            rejected: HashMap::new(),
        }
    }

    pub fn production(root: PathBuf) -> Self {
        Self::new(root, Duration::from_secs(1))
    }

    #[cfg(test)]
    pub fn immediate(root: PathBuf) -> Self {
        Self::new(root, Duration::ZERO)
    }

    #[cfg(test)]
    pub fn configure(&mut self, role: &str, base_url: &str, token: &str) {
        self.role = role.to_string();
        self.base_url = base_url.trim_end_matches('/').to_string();
        self.token = token.trim().to_string();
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

    pub fn tick(&mut self, now: Instant) -> Tick {
        let started = EPOCH.load(Ordering::Acquire);
        let mut missing_open = 0;
        for dir in queue::producer_dirs(&self.root) {
            if self.role == "hc" {
                continue;
            }
            if self.role == "client" && super::credential::read(&dir).is_err() {
                let count = std::fs::read_dir(&dir).into_iter().flatten().flatten()
                    .filter(|entry| entry.path().extension().is_some_and(|extension| extension == "open"))
                    .count() as u64;
                if count > 0 {
                    missing_open += count;
                    self.last_error = "missing producer token".to_string();
                }
                continue;
            }
            if !recover::is_owned(&dir) {
                if let Ok(Some(_lock)) = DirLock::try_acquire(&dir) {
                    if let Err(error) = recover::recover_dir(&dir) {
                        self.last_error = format!("recovery failed: {error}");
                    }
                }
            }
        }
        let jobs: Vec<_> = queue::list_jobs(&self.root).into_iter().filter(|job| {
            let Some(dir) = job.path.parent() else { return false };
            recover::is_owned(dir) || (self.role != "hc" && matches!(DirLock::try_acquire(dir), Ok(Some(_))))
        }).collect();
        if started == EPOCH.load(Ordering::Acquire) {
            self.pending = jobs.len() as u64 + missing_open;
            self.scan_epoch = Some(started);
        } else {
            self.scan_epoch = None;
        }
        if now < self.not_before {
            return Tick::Waiting(self.not_before);
        }
        if self.base_url.is_empty() {
            self.last_error = "no base url".to_string();
            return Tick::Idle;
        }
        let mut selected = None;
        for job in jobs.into_iter().filter(|job| queue::ready(job, self.manifest_settle)) {
            let Some(dir) = job.path.parent() else { continue };
            if self.role == "client" {
                if self.rejected.get(dir).is_some_and(|until| *until > now) {
                    self.last_error = "producer token rejected".to_string();
                    self.auth_failed = true;
                    continue;
                }
                match super::credential::read(dir) {
                    Ok(token) => { selected = Some((job, Some(token))); break; }
                    Err(_) => { self.last_error = "missing producer token".to_string(); continue; }
                }
            }
            selected = Some((job, None));
            break;
        }
        let Some((job, token)) = selected else { return Tick::Idle };
        let Some(dir) = job.path.parent() else { return Tick::Idle };
        let _lock = if recover::is_owned(dir) {
            None
        } else {
            match DirLock::try_acquire(dir) {
                Ok(Some(lock)) => Some(lock),
                _ => return Tick::Idle,
            }
        };
        match queue::send(&self.base_url, &self.root, &job, token.as_deref()) {
            Outcome::Acked => {
                self.rejected.remove(dir);
                self.finish_ack(now)
            },
            Outcome::Quarantined => {
                self.pending = self.pending.saturating_sub(1);
                self.last_error = "identityConflict".to_string();
                self.backoff_index = 0;
                self.not_before = now;
                Tick::Progress
            }
            Outcome::Auth { status } => {
                self.auth_failed = true;
                self.last_error = format!("http {status}");
                self.rejected.insert(dir.to_path_buf(), now + Duration::from_secs(60));
                Tick::Progress
            }
            Outcome::Retry { error } => {
                self.last_error = clip(&error);
                self.arm_backoff(now)
            }
        }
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

pub fn note_spooled() {
    EPOCH.fetch_add(1, Ordering::Release);
}

pub fn epoch() -> u64 {
    EPOCH.load(Ordering::Acquire)
}

fn clip(error: &str) -> String {
    error.chars().filter(|ch| *ch != '\n' && *ch != '\r').take(160).collect()
}
