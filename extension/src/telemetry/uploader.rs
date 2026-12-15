use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

use super::delivery::{self, SealId};
use super::queue::{self, Job, Outcome};
use super::retain;
use super::upload::Config;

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
    pub config: Config,
    pub pending: u64,
    acknowledged: u64,
    last_error: String,
    pub auth_failed: bool,
    gated: bool,
    rejected: HashMap<PathBuf, Instant>,
    holds: HashMap<PathBuf, Hold>,
    missing: HashSet<PathBuf>,
    cleanup: HashMap<PathBuf, String>,
}

impl Uploader {
    pub fn new(root: PathBuf) -> Self {
        Self {
            config: Config { root, role: "server".to_string(), ..Config::new() },
            pending: 0,
            acknowledged: 0,
            last_error: String::new(),
            auth_failed: false,
            gated: false,
            rejected: HashMap::new(),
            holds: HashMap::new(),
            missing: HashSet::new(),
            cleanup: HashMap::new(),
        }
    }

    pub fn gated(mut self) -> Self {
        self.gated = true;
        self
    }

    #[cfg(test)]
    pub fn configure(&mut self, role: &str, base_url: &str, token: &str) {
        self.config.role = role.to_string();
        self.config.base_url = base_url.trim_end_matches('/').to_string();
        self.config.token = token.trim().to_string();
    }

    #[cfg(test)]
    pub fn place(&mut self, root: &Path, slot: &super::identity::Slot) {
        self.config.root = root.to_path_buf();
        self.config.server = slot.server.clone();
        self.config.slot = slot.slot.clone();
        self.config.launch = slot.launch.clone();
    }

    pub fn last_error(&self) -> &str {
        &self.last_error
    }

    pub fn token_missing(&self) -> bool {
        !self.missing.is_empty()
    }

    pub fn next_retry(&self) -> Option<Instant> {
        self.holds.values().map(|hold| hold.until).chain(self.rejected.values().copied()).min()
    }

    #[cfg(test)]
    pub fn acknowledged(&self) -> u64 {
        self.acknowledged
    }

    fn phase<T>(&self, action: impl FnOnce() -> T) -> Option<T> {
        if self.gated { super::owner::upload_phase(action) } else { Some(action()) }
    }

    pub fn tick(&mut self, now: Instant) -> Tick {
        let client = self.config.role == "client";
        if !client && (self.config.slot.is_empty() || self.config.launch.is_empty()) {
            self.pending = 0;
            return Tick::Idle;
        }
        let slot_dir = if client { self.config.root.clone() } else { self.config.root.join(&self.config.server).join(&self.config.slot) };
        let base = if client { slot_dir.clone() } else { slot_dir.join(&self.config.launch) };
        let Some(listed) = self.phase(|| {
            if slot_dir.is_file() {
                return Err(std::io::Error::other("slot path is not a directory"));
            }
            retain_client(&self.config);
            queue::list_jobs(&base)
        }) else {
            return Tick::Idle;
        };
        let mut jobs = match listed {
            Ok(jobs) => jobs,
            Err(error) => {
                self.last_error = clip(&error.to_string());
                return Tick::Waiting(now + Duration::from_secs(2));
            }
        };
        self.settle_cleanup();
        self.forget_left(&jobs);
        jobs.retain(|job| !self.cleanup.contains_key(&job.path));
        self.pending = jobs.len() as u64;
        if self.config.base_url.is_empty() {
            self.last_error = "no base url".to_string();
            return Tick::Idle;
        }
        let final_seal = delivery::expected();
        if let Some(index) = jobs.iter().position(|job| final_seal.as_ref().is_some_and(|id| is_seal(job, id))) {
            let job = jobs.remove(index);
            jobs.insert(0, job);
        }
        let mut acted = false;
        let mut waiting: Option<Instant> = None;
        for job in jobs {
            if delivery::expected() != final_seal {
                return Tick::Progress;
            }
            if let Some(hold) = self.holds.get(&job.path) && hold.until > now {
                waiting = Some(waiting.map_or(hold.until, |until| until.min(hold.until)));
                continue;
            }
            let Some(dir) = job.path.parent().map(Path::to_path_buf) else { continue };
            let token = if client {
                match self.client_token(&dir, now) {
                    Some(token) => Some(token),
                    None => continue,
                }
            } else {
                None
            };
            let base = if client { super::credential::read_url(&dir) } else { None }.unwrap_or_else(|| self.config.base_url.clone());
            let Some(read) = self.phase(|| queue::read(&job)) else { break };
            let payload = match read {
                Ok(payload) => payload,
                Err(error) => {
                    self.arm_file(&job.path, now, &format!("read failed: {error}"));
                    acted = true;
                    continue;
                }
            };
            acted = true;
            match queue::deliver(&base, &job, &payload, token.as_deref()) {
                Outcome::Acked { receipt } => {
                    self.holds.remove(&job.path);
                    self.rejected.remove(&dir);
                    delivery::note(SealId { run: job.run_id.clone(), producer: job.producer_id.clone(), seg_no: job.seg_no, sha: payload.sha.clone() }, &receipt);
                    self.acknowledged += 1;
                    self.pending = self.pending.saturating_sub(1);
                    self.cleanup.insert(job.path.clone(), payload.sha);
                    self.settle_cleanup();
                }
                Outcome::Auth { status } => {
                    self.auth_failed = true;
                    self.last_error = format!("http {status}");
                    self.rejected.insert(dir, now + Duration::from_secs(60));
                }
                Outcome::Conflict => self.arm_file(&job.path, now, "http 409"),
                Outcome::Retry { error } => self.arm_file(&job.path, now, &error),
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

    fn client_token(&mut self, dir: &Path, now: Instant) -> Option<String> {
        if self.rejected.get(dir).is_some_and(|until| *until > now) {
            self.last_error = "producer token rejected".to_string();
            self.auth_failed = true;
            return None;
        }
        match super::credential::read(dir) {
            Ok(token) => {
                self.missing.remove(dir);
                Some(token)
            }
            Err(_) => {
                self.missing.insert(dir.to_path_buf());
                self.last_error = "missing producer token".to_string();
                None
            }
        }
    }

    fn settle_cleanup(&mut self) {
        let entries: Vec<(PathBuf, String)> = self.cleanup.iter().map(|(path, sha)| (path.clone(), sha.clone())).collect();
        for (path, sha) in entries {
            match self.phase(|| queue::remove_if_same(&path, &sha)) {
                Some(Ok(())) => {
                    self.cleanup.remove(&path);
                }
                Some(Err(error)) => log::warn!("telemetry cleanup of {} failed: {error}", path.display()),
                None => return,
            }
        }
    }

    fn forget_left(&mut self, jobs: &[Job]) {
        let live: HashSet<_> = jobs.iter().map(|job| job.path.clone()).collect();
        self.holds.retain(|path, _| live.contains(path));
        let parents: HashSet<_> = jobs.iter().filter_map(|job| job.path.parent().map(Path::to_path_buf)).collect();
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

    fn arm_file(&mut self, path: &Path, now: Instant, reason: &str) {
        let step = self.holds.get(path).map(|hold| hold.step).unwrap_or(0);
        let delay = BACKOFF[step.min(BACKOFF.len() - 1)];
        let next = if step + 1 < BACKOFF.len() { step + 1 } else { step };
        let reason = clip(reason);
        self.last_error = reason.clone();
        self.holds.insert(path.to_path_buf(), Hold { until: now + delay, step: next, reason });
    }
}

fn retain_client(config: &Config) {
    if config.role == "client" && !config.root.as_os_str().is_empty() {
        super::owner::with_active(|keep| {
            if let Err(error) = retain::remove_expired(&config.root, keep, SystemTime::now()) {
                log::warn!("client spool cleanup failed: {error}");
            }
        });
    }
}

fn is_seal(job: &Job, id: &SealId) -> bool {
    job.run_id == id.run && job.producer_id == id.producer && job.seg_no == id.seg_no
}

fn clip(error: &str) -> String {
    error.chars().filter(|ch| *ch != '\n' && *ch != '\r').take(160).collect()
}
