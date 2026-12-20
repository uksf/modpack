use std::io::{self, Seek, Write};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use super::Session;
use crate::telemetry::disk;
use crate::telemetry::format;
use crate::telemetry::spool_types::Done;

impl Session {
    pub fn push(&mut self, stamp: &str, rows: &str) -> io::Result<()> {
        match self.push_rows(stamp, rows, true) {
            Ok(()) => Ok(()),
            Err(error) if disk::is_inventory(&error) => {
                self.deferred.push((stamp.to_string(), rows.to_string()));
                Err(error)
            }
            Err(error) => Err(error),
        }
    }

    pub fn has_deferred(&self) -> bool {
        !self.deferred.is_empty()
    }

    pub fn refuse_deferred(&mut self) {
        for (_, rows) in self.deferred.drain(..) {
            let (valid, _) = crate::telemetry::frames::chargeable(&rows);
            self.dropped += valid;
        }
    }

    pub fn refuse_unwritten(&mut self) {
        self.refuse_deferred();
        self.dropped += self.pending_rows;
        self.pending_rows = 0;
        self.buf.clear();
        self.planned_header = None;
    }

    pub fn add_dropped(&mut self, count: u64) {
        self.dropped += count;
    }

    pub fn pending_rows(&self) -> u64 {
        self.pending_rows
    }

    fn note_overflow(&self) {
        crate::telemetry::warn::once(&self.run_id, &self.producer_id, crate::telemetry::segno::MAX_SEG);
    }

    pub fn dropped(&self) -> u64 {
        self.dropped
    }

    pub fn cut(&mut self) -> io::Result<()> {
        self.retry_deferred()?;
        self.flush_buf()?;
        if self.file.is_some() {
            self.seal_current()?;
        }
        Ok(())
    }

    pub fn poll(&mut self, now: Instant) -> io::Result<()> {
        self.retry_deferred()?;
        if !self.buf.is_empty() && (self.buf.len() >= 256 * 1024 || now.duration_since(self.last_block) >= self.limits.block_age) {
            self.flush_buf()?;
        }
        self.rotate_if_needed(now)?;
        self.sync_if_needed(now)
    }

    pub fn snapshot(&self) -> (u64, u64, u64) {
        (self.rows + self.pending_rows, self.bytes, self.segments)
    }

    pub fn seal(mut self) -> io::Result<Done> {
        if let Err(error) = self.retry_deferred() {
            if disk::is_inventory(&error) {
                self.refuse_deferred();
            } else {
                return Err(error);
            }
        }
        self.finish_open()?;
        Ok(Done { rows: self.rows, bytes: self.bytes, segments: self.segments, seg_no: self.seg_no, sha256: self.sha256.clone(), dropped: self.dropped })
    }

    fn retry_deferred(&mut self) -> io::Result<()> {
        while !self.deferred.is_empty() {
            let (stamp, rows) = self.deferred[0].clone();
            self.push_rows(&stamp, &rows, false)?;
            self.deferred.remove(0);
        }
        Ok(())
    }

    fn finish_open(&mut self) -> io::Result<()> {
        self.seal_unsealed()?;
        self.flush_buf()?;
        if self.file.is_some() {
            self.seal_current()?;
        }
        Ok(())
    }

    fn push_rows(&mut self, stamp: &str, rows: &str, charge_gaps: bool) -> io::Result<()> {
        let (decoded, gaps) = crate::telemetry::frames::groups(stamp, rows);
        if charge_gaps {
            self.dropped += gaps;
        }
        let count = decoded.iter().map(|group| group.rows.len() as u64).sum::<u64>();
        if count == 0 {
            return Ok(());
        }
        let header = if self.file.is_none() {
            match self.preview_header() {
                Ok(text) => Some(text),
                Err(error) if crate::telemetry::segno::is_overflow(&error) => {
                    self.note_overflow();
                    self.dropped += count;
                    return Ok(());
                }
                Err(error) => return Err(disk::as_inventory(&self.slot_dir, error)),
            }
        } else {
            None
        };
        let start = self.buf.len();
        for group in &decoded {
            format::encode_batch(&mut self.buf, &group.stamp, &group.rows);
        }
        let header_len = header.as_ref().map(|text| text.len() as u64).unwrap_or(0);
        match self.admits(header_len) {
            Ok(true) => {}
            Ok(false) => {
                self.buf.truncate(start);
                self.dropped += count;
                return Ok(());
            }
            Err(error) => {
                self.buf.truncate(start);
                return Err(error);
            }
        }
        if self.planned_header.is_none() {
            self.planned_header = header;
        }
        self.pending_rows += count;
        Ok(())
    }

    fn preview_header(&self) -> io::Result<String> {
        if let Some(header) = &self.planned_header {
            return Ok(header.clone());
        }
        let seg = crate::telemetry::segno::peek(&self.slot_dir, self.scan_launch(), &self.run_id, &self.producer_id)?;
        let (offset_ms, rtt_ms) = crate::telemetry::clock::snapshot();
        Ok(format::header_line(&self.run_id, &self.producer_id, &self.role, seg, opened_ms(), offset_ms, rtt_ms))
    }

    fn ensure_file(&mut self) -> io::Result<()> {
        if self.file.is_some() {
            return Ok(());
        }
        let seg = match crate::telemetry::segno::allocate(&self.slot_dir, self.scan_launch(), &self.run_id, &self.producer_id) {
            Ok(seg) => seg,
            Err(error) if crate::telemetry::segno::is_overflow(&error) => {
                self.note_overflow();
                self.dropped += self.pending_rows;
                self.pending_rows = 0;
                self.buf.clear();
                self.planned_header = None;
                return Ok(());
            }
            Err(error) => return Err(disk::as_inventory(&self.slot_dir, error)),
        };
        let path = self.dir.join(format!("{seg:06}.open"));
        let header = self.planned_header.take().filter(|text| header_number(text) == Some(seg)).unwrap_or_else(|| {
            let (offset_ms, rtt_ms) = crate::telemetry::clock::snapshot();
            format::header_line(&self.run_id, &self.producer_id, &self.role, seg, opened_ms(), offset_ms, rtt_ms)
        });
        if !self.admits(header.len() as u64)? {
            self.dropped += self.pending_rows;
            self.pending_rows = 0;
            self.buf.clear();
            return Ok(());
        }
        let mut file = crate::telemetry::publish::create_exclusive(&path)?;
        if let Err(error) = file.write_all(header.as_bytes()).and_then(|()| file.sync_all()) {
            drop(file);
            let _ = std::fs::remove_file(&path);
            return Err(error);
        }
        disk::fsync_dir(&self.dir)?;
        self.note_written(header.len() as u64);
        self.file = Some(file);
        self.seg_no = seg;
        self.opened = Some(Instant::now());
        self.last_sync = Instant::now();
        Ok(())
    }

    fn flush_buf(&mut self) -> io::Result<()> {
        if self.buf.is_empty() {
            return Ok(());
        }
        let header_len = if self.file.is_none() {
            match self.preview_header() {
                Ok(text) => text.len() as u64,
                Err(error) if crate::telemetry::segno::is_overflow(&error) => {
                    self.note_overflow();
                    self.dropped += self.pending_rows;
                    self.pending_rows = 0;
                    self.buf.clear();
                    return Ok(());
                }
                Err(error) => return Err(disk::as_inventory(&self.slot_dir, error)),
            }
        } else {
            0
        };
        if !self.admits(header_len)? {
            self.dropped += self.pending_rows;
            self.pending_rows = 0;
            self.buf.clear();
            self.planned_header = None;
            return Ok(());
        }
        self.ensure_file()?;
        let fault = super::write::take_fault(&self.dir);
        let Some(file) = self.file.as_mut() else { return Ok(()) };
        let boundary = file.stream_position()?;
        if let Err(error) = super::write::write_body(file, &self.buf, fault) {
            super::write::keep_complete_prefix(file, boundary, &mut self.buf, &mut self.pending_rows, &mut self.rows);
            self.open_bytes = file.stream_position().unwrap_or(self.open_bytes);
            self.used = None;
            return Err(error);
        }
        self.note_written(self.buf.len() as u64);
        self.rows += self.pending_rows;
        self.pending_rows = 0;
        self.buf.clear();
        self.last_block = Instant::now();
        Ok(())
    }
}

fn opened_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|duration| duration.as_millis() as u64).unwrap_or(0)
}

fn header_number(header: &str) -> Option<u32> {
    header.split('\t').nth(4)?.trim().parse().ok()
}
