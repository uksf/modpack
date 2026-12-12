use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use super::disk;
use super::format;
use super::identity::Slot;
use super::lock::SlotLock;
pub use super::spool_types::{Done, Limits};

pub struct Session {
    dir: PathBuf,
    slot_dir: PathBuf,
    run_id: String,
    producer_id: String,
    role: String,
    limits: Limits,
    lock: Option<SlotLock>,
    bound: bool,
    file: Option<std::fs::File>,
    seg_no: u32,
    opened: Option<Instant>,
    last_block: Instant,
    last_sync: Instant,
    buf: Vec<u8>,
    pending_rows: u64,
    segment_rows: u64,
    rows: u64,
    bytes: u64,
    segments: u64,
    dropped: u64,
    sha256: String,
    planned_header: Option<String>,
    deferred: Option<(String, String)>,
}

impl Session {
    pub fn open(root: &Path, slot: &Slot, run_id: &str, producer_id: &str, role: &str, limits: Limits) -> io::Result<Self> {
        let slot_dir = super::identity::slot_dir(root, slot);
        let lock = if super::owner::owns(&slot_dir) { None } else { Some(SlotLock::acquire(&slot_dir)?) };
        disk::seal_leftovers(&slot_dir)?;
        let dir = super::identity::producer_dir(root, slot, run_id, producer_id);
        disk::ensure_dir(&dir)?;
        let now = Instant::now();
        Ok(Self {
            dir,
            slot_dir,
            run_id: run_id.to_string(),
            producer_id: producer_id.to_string(),
            role: role.to_string(),
            limits,
            lock,
            bound: false,
            file: None,
            seg_no: 0,
            opened: None,
            last_block: now,
            last_sync: now,
            buf: Vec::new(),
            pending_rows: 0,
            segment_rows: 0,
            rows: 0,
            bytes: 0,
            segments: 0,
            dropped: 0,
            sha256: String::new(),
            planned_header: None,
            deferred: None,
        })
    }

    pub fn mark_bound(&mut self) {
        self.bound = true;
    }

    pub fn push(&mut self, stamp: &str, rows: &str) -> io::Result<()> {
        match self.push_rows(stamp, rows) {
            Ok(()) => Ok(()),
            Err(error) if disk::is_inventory(&error) => {
                self.deferred = Some((stamp.to_string(), rows.to_string()));
                Err(error)
            }
            Err(error) => Err(error),
        }
    }

    pub fn dropped(&self) -> u64 {
        self.dropped
    }

    pub fn cut(&mut self) -> io::Result<()> {
        self.flush_buf()?;
        if self.file.is_some() {
            self.seal_current()?;
        }
        Ok(())
    }

    pub fn poll(&mut self, now: Instant) -> io::Result<()> {
        if let Some((stamp, rows)) = self.deferred.clone() {
            self.push_rows(&stamp, &rows)?;
            self.deferred = None;
        }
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
        self.finish_open()?;
        let done = Done {
            rows: self.rows,
            bytes: self.bytes,
            segments: self.segments,
            seg_no: self.seg_no,
            sha256: self.sha256.clone(),
            dropped: self.dropped,
        };
        if self.bound && let Some(lock) = self.lock.take() {
            super::owner::adopt(self.slot_dir.clone(), lock);
        }
        Ok(done)
    }

    fn finish_open(&mut self) -> io::Result<()> {
        self.flush_buf()?;
        if self.file.is_some() {
            self.seal_current()?;
        }
        Ok(())
    }

    fn push_rows(&mut self, stamp: &str, rows: &str) -> io::Result<()> {
        let (decoded, gaps) = super::frames::groups(stamp, rows);
        self.dropped += gaps;
        let mut encoded = Vec::new();
        let mut count = 0_u64;
        for group in decoded {
            if group.rows.is_empty() {
                continue;
            }
            encoded.extend(format::encode_batch(&group.stamp, &group.rows));
            count += group.rows.len() as u64;
        }
        if count == 0 {
            return Ok(());
        }
        let header = if self.file.is_none() { Some(self.preview_header()?) } else { None };
        let header_len = header.as_ref().map(|text| text.len() as u64).unwrap_or(0);
        let slot_bytes = disk::tree_bytes(&self.slot_dir)?;
        if slot_bytes.saturating_add(self.buf.len() as u64).saturating_add(encoded.len() as u64).saturating_add(header_len) > self.limits.disk_cap {
            self.dropped += count;
            return Ok(());
        }
        if self.planned_header.is_none() {
            self.planned_header = header;
        }
        self.buf.extend(encoded);
        self.pending_rows += count;
        Ok(())
    }

    fn preview_header(&self) -> io::Result<String> {
        if let Some(header) = &self.planned_header {
            return Ok(header.clone());
        }
        let seg = super::segno::peek(&self.dir)?;
        Ok(format::header_line(&self.run_id, &self.producer_id, &self.role, seg, opened_ms(), super::clock::snapshot().0, super::clock::snapshot().1))
    }

    fn ensure_file(&mut self) -> io::Result<()> {
        if self.file.is_some() {
            return Ok(());
        }
        let seg = super::segno::allocate(&self.dir)?;
        let path = self.dir.join(format!("{seg:06}.open"));
        let header = self.planned_header.take().filter(|text| header_number(text) == Some(seg)).unwrap_or_else(|| {
            let (offset_ms, rtt_ms) = super::clock::snapshot();
            format::header_line(&self.run_id, &self.producer_id, &self.role, seg, opened_ms(), offset_ms, rtt_ms)
        });
        let slot_bytes = disk::tree_bytes(&self.slot_dir)?;
        if slot_bytes.saturating_add(header.len() as u64).saturating_add(self.buf.len() as u64) > self.limits.disk_cap {
            self.dropped += self.pending_rows;
            self.pending_rows = 0;
            self.buf.clear();
            return Ok(());
        }
        let mut file = super::publish::create_exclusive(&path)?;
        file.write_all(header.as_bytes())?;
        file.sync_all()?;
        disk::fsync_dir(&self.dir)?;
        self.file = Some(file);
        self.seg_no = seg;
        self.opened = Some(Instant::now());
        self.segment_rows = 0;
        self.last_sync = Instant::now();
        Ok(())
    }

    fn flush_buf(&mut self) -> io::Result<()> {
        if self.buf.is_empty() {
            return Ok(());
        }
        let header_len = if self.file.is_none() { self.preview_header()?.len() as u64 } else { 0 };
        let slot_bytes = disk::tree_bytes(&self.slot_dir)?;
        if slot_bytes.saturating_add(self.buf.len() as u64).saturating_add(header_len) > self.limits.disk_cap {
            self.dropped += self.pending_rows;
            self.pending_rows = 0;
            self.buf.clear();
            self.planned_header = None;
            return Ok(());
        }
        self.ensure_file()?;
        let Some(file) = self.file.as_mut() else { return Ok(()) };
        file.write_all(&self.buf)?;
        self.segment_rows += self.pending_rows;
        self.rows += self.pending_rows;
        self.pending_rows = 0;
        self.buf.clear();
        self.last_block = Instant::now();
        Ok(())
    }

    fn rotate_if_needed(&mut self, now: Instant) -> io::Result<()> {
        let Some(file) = self.file.as_ref() else { return Ok(()) };
        let size = file.metadata()?.len();
        let age = self.opened.map(|opened| now.duration_since(opened)).unwrap_or_default();
        if size >= self.limits.max_bytes || age >= self.limits.max_age {
            self.seal_current()?;
        }
        Ok(())
    }

    fn sync_if_needed(&mut self, now: Instant) -> io::Result<()> {
        if now.duration_since(self.last_sync) < self.limits.sync_age {
            return Ok(());
        }
        if let Some(file) = self.file.as_mut() {
            file.sync_data()?;
            self.last_sync = now;
        }
        Ok(())
    }

    fn seal_current(&mut self) -> io::Result<()> {
        let Some(mut file) = self.file.take() else { return Ok(()) };
        file.flush()?;
        file.sync_all()?;
        drop(file);
        let open = self.dir.join(format!("{:06}.open", self.seg_no));
        let sealed = disk::seal_open(&open)?;
        self.bytes += sealed.bytes;
        self.segments += 1;
        self.sha256 = sealed.sha256;
        self.opened = None;
        self.segment_rows = 0;
        Ok(())
    }
}

fn opened_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|duration| duration.as_millis() as u64).unwrap_or(0)
}

fn header_number(header: &str) -> Option<u32> {
    header.split('\t').nth(4)?.trim().parse().ok()
}
