use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::RecvTimeoutError;
use std::time::{Duration, Instant};

use super::super::delivery::{self, SealId};
use super::super::queue::{self, Job, Outcome, Payload};
use super::{Hold, Tick, Uploader, BACKOFF};

impl Uploader {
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
            queue::list_jobs(&base)
        }) else {
            return Tick::Idle;
        };
        let mut jobs = match listed {
            Ok(jobs) => jobs,
            Err(error) => {
                self.last_error = clip(&error.to_string());
                return Tick::Waiting(self.at(now) + Duration::from_secs(2));
            }
        };
        self.settle_cleanup();
        let scanned = self.at(now);
        self.forget_left(&jobs, scanned);
        jobs.retain(|job| !self.cleanup.contains_key(&job.path));
        self.pending = jobs.len() as u64;
        self.eligible = jobs.iter().filter_map(|job| job.path.parent().and_then(|dir| self.held_until(&job.path, dir, scanned))).min();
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
            let Some(dir) = job.path.parent().map(Path::to_path_buf) else { continue };
            if let Some(until) = self.held_until(&job.path, &dir, self.at(now)) {
                waiting = Some(waiting.map_or(until, |earliest| earliest.min(until)));
                if client && self.rejected.contains_key(&dir) {
                    self.last_error = "producer token rejected".to_string();
                    self.auth_failed = true;
                }
                continue;
            }
            let (base, token) = if client {
                match self.client_credential(&dir) {
                    Some(credential) => (credential.url.unwrap_or_else(|| self.config.base_url.clone()), Some(credential.token)),
                    None => continue,
                }
            } else {
                (self.config.base_url.clone(), None)
            };
            let Some(read) = self.phase(|| queue::read(&job)) else { break };
            let payload = match read {
                Ok(payload) => payload,
                Err(error) => {
                    self.arm_file(&job.path, self.at(now), &format!("read failed: {error}"));
                    acted = true;
                    continue;
                }
            };
            acted = true;
            let sha = payload.sha.clone();
            let Some(outcome) = dispatch(base, &job, payload, token, final_seal.as_ref()) else { return Tick::Progress };
            let now = self.at(now);
            match outcome {
                Outcome::Acked { receipt } => {
                    self.holds.remove(&job.path);
                    self.rejected.remove(&dir);
                    delivery::note(SealId { run: job.run_id.clone(), producer: job.producer_id.clone(), seg_no: job.seg_no, sha: sha.clone() }, &receipt);
                    self.acknowledged += 1;
                    self.pending = self.pending.saturating_sub(1);
                    self.cleanup.insert(job.path.clone(), sha);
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

    fn held_until(&self, path: &Path, dir: &Path, now: Instant) -> Option<Instant> {
        let file = self.holds.get(path).map(|hold| hold.until);
        let producer = self.rejected.get(dir).copied();
        file.into_iter().chain(producer).filter(|until| *until > now).max()
    }

    fn client_credential(&mut self, dir: &Path) -> Option<super::super::credential::Credential> {
        match super::super::credential::read(dir) {
            Ok(credential) => {
                self.missing.remove(dir);
                Some(credential)
            }
            Err(error) => {
                if self.missing.insert(dir.to_path_buf()) && error.kind() != std::io::ErrorKind::NotFound {
                    log::warn!("telemetry uploads for {} stopped: {error}", dir.display());
                }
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

    fn forget_left(&mut self, jobs: &[Job], now: Instant) {
        let live: HashSet<_> = jobs.iter().map(|job| job.path.clone()).collect();
        self.holds.retain(|path, hold| live.contains(path) || hold.until > now);
        let parents: HashSet<_> = jobs.iter().filter_map(|job| job.path.parent().map(Path::to_path_buf)).collect();
        self.missing.retain(|dir| parents.contains(dir));
        self.rejected.retain(|_, until| *until > now);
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

fn dispatch(base: String, job: &Job, payload: Payload, token: Option<String>, final_seal: Option<&SealId>) -> Option<Outcome> {
    if final_seal.is_some_and(|id| is_seal(job, id)) {
        return Some(queue::deliver(&base, job, &payload, token.as_deref()));
    }
    let (sent, outcome) = std::sync::mpsc::channel();
    let owned = job.clone();
    std::thread::Builder::new()
        .name("uksf-telemetry-put".to_string())
        .spawn(move || {
            let _ = sent.send(queue::deliver(&base, &owned, &payload, token.as_deref()));
        })
        .ok()?;
    loop {
        match outcome.recv_timeout(Duration::from_millis(20)) {
            Ok(outcome) => return Some(outcome),
            Err(RecvTimeoutError::Timeout) if delivery::expected().as_ref() == final_seal => {}
            Err(_) => return None,
        }
    }
}

fn is_seal(job: &Job, id: &SealId) -> bool {
    job.run_id == id.run && job.producer_id == id.producer && job.seg_no == id.seg_no
}

fn clip(error: &str) -> String {
    error.chars().filter(|ch| *ch != '\n' && *ch != '\r').take(160).collect()
}
