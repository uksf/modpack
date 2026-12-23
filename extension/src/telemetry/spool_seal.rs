use std::io::{self, Write};
use std::time::Instant;

use super::{Session, Unsealed};
use crate::telemetry::disk;
use crate::telemetry::spool_types::SealedSegment;

impl Session {
    pub(super) fn rotate_if_needed(&mut self, now: Instant) -> io::Result<()> {
        let Some(file) = self.file.as_ref() else { return Ok(()) };
        #[cfg(test)]
        super::write::step_fault(&self.dir, "metadata")?;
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
            #[cfg(test)]
            super::write::step_fault(&self.dir, "sync")?;
            file.sync_data()?;
            self.last_sync = now;
        }
        Ok(())
    }

    pub(super) fn seal_current(&mut self) -> io::Result<()> {
        let Some(file) = self.file.as_mut() else { return Ok(()) };
        #[cfg(test)]
        super::write::step_fault(&self.dir, "rotate-sync")?;
        file.flush()?;
        file.sync_all()?;
        self.file = None;
        let open = self.dir.join(format!("{:06}.open", self.seg_no));
        self.open_bytes = 0;
        self.opened = None;
        self.used = None;
        self.unsealed = Some(Unsealed { open, rows: self.segment_rows });
        self.seal_unsealed()
    }

    pub(super) fn seal_unsealed(&mut self) -> io::Result<()> {
        let Some(Unsealed { open, rows }) = &self.unsealed else { return Ok(()) };
        if disk::absent(open)? {
            log::error!("telemetry segment {} vanished before its seal with {rows} rows", open.display());
            self.dropped += rows;
        } else {
            let sealed = disk::seal_open(open, &self.numbering)?;
            let seg_no = sealed.path.file_name().and_then(|name| name.to_str()).and_then(crate::telemetry::segno::parse_sealed_name).unwrap_or(self.seg_no);
            self.last_sealed = Some(SealedSegment { seg_no, sha256: sealed.sha256 });
        }
        self.unsealed = None;
        Ok(())
    }
}
