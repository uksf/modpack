use std::path::Path;
use std::sync::mpsc::{Receiver, TryRecvError};
use std::time::{Duration, Instant};

use super::super::delivery::{self, SealId};
use super::super::queue::{self, Job, Outcome, Payload};
use super::Uploader;

pub(super) struct Flight {
    base: String,
    job: Job,
    sha: String,
    outcome: Receiver<Outcome>,
}

impl Flight {
    pub(super) fn carries(&self, path: &Path) -> bool {
        self.job.path == path
    }
}

pub(super) fn launch(base: String, job: &Job, payload: Payload, token: Option<String>) -> std::io::Result<Flight> {
    let (sent, outcome) = std::sync::mpsc::channel();
    let (owned, sha, address) = (job.clone(), payload.sha.clone(), base.clone());
    std::thread::Builder::new().name("uksf-telemetry-put".to_string()).spawn(move || {
        let _ = sent.send(queue::deliver(&base, &owned, &payload, token.as_deref()));
        super::super::wake::signal();
    })?;
    Ok(Flight { base: address, job: job.clone(), sha, outcome })
}

pub(super) fn is_seal(job: &Job, id: &SealId) -> bool {
    job.run_id == id.run && job.producer_id == id.producer && job.seg_no == id.seg_no
}

impl Uploader {
    pub(super) fn land(&mut self, now: Instant) {
        for final_slot in [false, true] {
            let slot = if final_slot { &mut self.final_flight } else { &mut self.flight };
            let Some(flight) = slot.take() else { continue };
            match flight.outcome.try_recv() {
                Ok(outcome) => {
                    let at = self.at(now);
                    let is_final = final_slot || delivery::outstanding().is_some_and(|id| is_seal(&flight.job, &id));
                    self.settle(&flight.base, &flight.job, is_final, flight.sha, outcome, at);
                }
                Err(TryRecvError::Empty) => {
                    let slot = if final_slot { &mut self.final_flight } else { &mut self.flight };
                    *slot = Some(flight);
                }
                Err(TryRecvError::Disconnected) => self.arm_file(&flight.job.path, self.at(now), "upload thread disconnected"),
            }
        }
    }

    fn settle(&mut self, base: &str, job: &Job, is_final: bool, sha: String, outcome: Outcome, now: Instant) {
        let Some(dir) = job.path.parent().map(Path::to_path_buf) else { return };
        if !matches!(outcome, Outcome::Unreachable { .. }) {
            self.address_recovered(base);
        }
        match outcome {
            Outcome::Acked { receipt } => {
                self.file_recovered(&job.path);
                self.folder_recovered(&dir);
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
                self.folder_failed(&dir, self.last_error.clone());
                self.rejected.insert(dir, now + Duration::from_secs(60));
            }
            Outcome::Conflict => self.arm_file(&job.path, now, "http 409"),
            Outcome::Unreachable { error } if !is_final => self.arm_address(base, now, &error),
            Outcome::Unreachable { error } | Outcome::Retry { error } => self.arm_file(&job.path, now, &error),
        }
    }
}
