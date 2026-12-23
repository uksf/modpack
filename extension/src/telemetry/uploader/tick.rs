use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::super::delivery;
use super::super::queue::{self, Job};
use super::flight::{self, is_seal};
use super::{Tick, Uploader};

impl Uploader {
    pub fn tick(&mut self, now: Instant) -> Tick {
        self.land(now);
        if self.flight.is_some() && (self.final_flight.is_some() || delivery::outstanding().is_none()) {
            return Tick::Idle;
        }
        let client = self.config.role == "client";
        if !client && (self.config.slot.is_empty() || self.config.launch.is_empty()) {
            return Tick::Idle;
        }
        let slot_dir = if client { self.config.root.clone() } else { self.config.root.join(&self.config.server).join(&self.config.slot) };
        let base = if client { slot_dir.clone() } else { slot_dir.join(&self.config.launch) };
        let ordered = delivery::outstanding();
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
                self.folder_failed(&slot_dir, format!("listing failed: {error}"));
                return Tick::Waiting(self.at(now) + Duration::from_secs(2));
            }
        };
        self.folder_recovered(&slot_dir);
        #[cfg(test)]
        super::super::upload::drain_fixture::listed(&base);
        self.settle_cleanup();
        let scanned = self.at(now);
        self.forget_left(&jobs, scanned);
        jobs.retain(|job| !self.cleanup.contains_key(&job.path));
        self.eligible = jobs.iter().filter_map(|job| job.path.parent().and_then(|dir| self.held_until(&job.path, dir, scanned)))
            .chain(self.addresses.values().map(|hold| hold.until).filter(|until| *until > scanned)).min();
        if self.config.base_url.is_empty() {
            return Tick::Idle;
        }
        #[cfg(test)]
        {
            self.scan_started = now;
            self.scan_paths = jobs.iter().map(|job| job.path.clone()).collect();
        }
        jobs.retain(|job| !self.flight.as_ref().is_some_and(|flight| flight.carries(&job.path))
            && !self.final_flight.as_ref().is_some_and(|flight| flight.carries(&job.path)));
        let cursor = self.cursor.as_ref();
        jobs.sort_by_key(|job| {
            let seal = ordered.as_ref().is_some_and(|id| is_seal(job, id));
            let visited = cursor.as_ref().is_some_and(|(modified, path)| (job.modified, job.path.as_path()) <= (*modified, path.as_path()));
            (!seal, visited)
        });
        let mut acted = false;
        let mut waiting: Option<Instant> = None;
        let mut destinations = HashMap::new();
        for job in jobs {
            if fresh_final(&ordered) {
                return Tick::Progress;
            }
            let final_job = delivery::outstanding().is_some_and(|id| is_seal(&job, &id));
            if if final_job { self.final_flight.is_some() } else { self.flight.is_some() } {
                continue;
            }
            let Some(dir) = job.path.parent().map(Path::to_path_buf) else { continue };
            if let Some(until) = self.held_until(&job.path, &dir, self.at(now)) {
                waiting = Some(waiting.map_or(until, |earliest| earliest.min(until)));
                continue;
            }
            let Some((base, token)) = destinations.entry(dir).or_insert_with_key(|dir| self.destination(dir)).clone() else { continue };
            if !final_job && let Some(until) = self.addresses.get(&base).map(|hold| hold.until).filter(|until| *until > self.at(now)) {
                waiting = Some(waiting.map_or(until, |earliest| earliest.min(until)));
                continue;
            }
            let Some(read) = self.phase(|| queue::read(&job)) else { break };
            let payload = match read {
                Ok(payload) => payload,
                Err(error) => {
                    self.arm_file(&job.path, self.at(now), &format!("read failed: {error}"));
                    acted = true;
                    continue;
                }
            };
            #[cfg(test)]
            super::super::upload::drain_fixture::prepared(&job.path);
            if fresh_final(&ordered) {
                return Tick::Progress;
            }
            let final_job = delivery::outstanding().is_some_and(|id| is_seal(&job, &id));
            if if final_job { self.final_flight.is_some() } else { self.flight.is_some() } {
                continue;
            }
            acted = true;
            match flight::launch(base, &job, payload, token) {
                Ok(launched) => {
                    #[cfg(test)]
                    self.launched.push(format!("/telemetry/runs/{}/producers/{}/segments/{}", job.run_id, job.producer_id, job.seg_no));
                    if final_job {
                        self.final_flight = Some(launched);
                    } else {
                        self.cursor = Some((job.modified, job.path.clone()));
                        self.flight = Some(launched);
                    }
                },
                Err(error) => {
                    self.arm_file(&job.path, self.at(now), &format!("upload thread failed: {error}"));
                    continue;
                }
            }
            self.land(now);
        }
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

    fn destination(&mut self, dir: &Path) -> Option<(String, Option<String>)> {
        if self.config.role != "client" {
            return Some((self.config.base_url.clone(), None));
        }
        let credential = self.client_credential(dir)?;
        Some((credential.url, Some(credential.token)))
    }

    fn client_credential(&mut self, dir: &Path) -> Option<super::super::credential::Credential> {
        match super::super::credential::read(dir) {
            Ok(credential) => Some(credential),
            Err(error) => {
                let reason = if error.kind() == std::io::ErrorKind::NotFound { "missing producer token".to_string() } else { format!("unreadable producer token: {error}") };
                self.folder_failed(dir, reason);
                None
            }
        }
    }

    pub(super) fn settle_cleanup(&mut self) {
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
        self.addresses.retain(|_, hold| !jobs.is_empty() || hold.until > now);
        let parents: HashSet<_> = jobs.iter().filter_map(|job| job.path.parent().map(Path::to_path_buf)).collect();
        self.rejected.retain(|_, until| *until > now);
        self.folder_faults.retain(|dir, _| parents.contains(dir) || self.rejected.contains_key(dir));
    }
}

fn fresh_final(ordered: &Option<delivery::SealId>) -> bool {
    delivery::outstanding().is_some_and(|id| ordered.as_ref() != Some(&id))
}
