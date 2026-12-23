use std::fmt::Display;
use std::path::Path;
use std::time::Instant;

use super::tick::clip;
use super::{Hold, Uploader};

fn failed(subject: impl Display, reason: &str) {
    log::warn!("telemetry upload failed for {subject}: {reason}");
}

fn recovered(subject: impl Display) {
    log::info!("telemetry upload works again for {subject}");
}

fn next_hold(subject: impl Display, previous: Option<&Hold>, now: Instant, reason: &str) -> Hold {
    let reason = clip(reason);
    if previous.is_none_or(|hold| hold.reason != reason) {
        failed(subject, &reason);
    }
    Hold::after(previous, now, reason)
}

impl Uploader {
    pub(super) fn arm_file(&mut self, path: &Path, now: Instant, reason: &str) {
        let hold = next_hold(path.display(), self.holds.get(path), now, reason);
        self.last_error = hold.reason.clone();
        self.holds.insert(path.to_path_buf(), hold);
    }

    pub(super) fn file_recovered(&mut self, path: &Path) {
        if self.holds.remove(path).is_some() {
            recovered(path.display());
        }
    }

    pub(super) fn arm_address(&mut self, base: &str, now: Instant, reason: &str) {
        let hold = next_hold(base, self.addresses.get(base), now, reason);
        self.last_error = hold.reason.clone();
        self.addresses.insert(base.to_string(), hold);
    }

    pub(super) fn address_recovered(&mut self, base: &str) {
        if self.addresses.remove(base).is_some() {
            recovered(base);
        }
    }

    pub(super) fn folder_failed(&mut self, dir: &Path, reason: String) {
        if self.folder_faults.get(dir) != Some(&reason) {
            failed(dir.display(), &reason);
            self.folder_faults.insert(dir.to_path_buf(), reason);
        }
    }

    pub(super) fn folder_recovered(&mut self, dir: &Path) {
        if self.folder_faults.remove(dir).is_some() {
            recovered(dir.display());
        }
    }
}
