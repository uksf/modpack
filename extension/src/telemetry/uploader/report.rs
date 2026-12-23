use std::fmt::Display;
use std::path::Path;

use super::Uploader;

pub(super) fn failed(subject: impl Display, reason: &str) {
    log::warn!("telemetry upload failed for {subject}: {reason}");
}

pub(super) fn recovered(subject: impl Display) {
    log::info!("telemetry upload works again for {subject}");
}

impl Uploader {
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
