use std::io::{self, Write};
use std::time::Instant;

use super::Session;
use crate::telemetry::disk;

impl Session {
    pub(super) fn rotate_if_needed(&mut self, now: Instant) -> io::Result<()> {
        let Some(file) = self.file.as_ref() else { return Ok(()) };
        let size = file.metadata()?.len();
        let age = self.opened.map(|opened| now.duration_since(opened)).unwrap_or_default();
        if size >= self.limits.max_bytes || age >= self.limits.max_age {
            self.seal_current()?;
        }
        Ok(())
    }

    pub(super) fn sync_if_needed(&mut self, now: Instant) -> io::Result<()> {
        if now.duration_since(self.last_sync) < self.limits.sync_age {
            return Ok(());
        }
        if let Some(file) = self.file.as_mut() {
            file.sync_data()?;
            self.last_sync = now;
        }
        Ok(())
    }

    pub(super) fn seal_current(&mut self) -> io::Result<()> {
        let Some(mut file) = self.file.take() else { return Ok(()) };
        file.flush()?;
        file.sync_all()?;
        drop(file);
        let open = self.dir.join(format!("{:06}.open", self.seg_no));
        let sealed = disk::seal_open(&open, &self.numbering)?;
        self.open_bytes = 0;
        if let Some(number) = sealed.path.file_name().and_then(|name| name.to_str()).and_then(crate::telemetry::segno::parse_sealed_name) {
            self.seg_no = number;
        }
        self.bytes += sealed.bytes;
        self.segments += 1;
        self.sha256 = sealed.sha256;
        self.opened = None;
        self.segment_rows = 0;
        Ok(())
    }
}
