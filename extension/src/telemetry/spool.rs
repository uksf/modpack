use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use super::disk;
use super::format;
use super::identity::Slot;
use super::lock::SlotLock;
use super::spool_types::{Done, Limits};

pub struct Pushed {
    pub accepted: u64,
    pub dropped: u64,
}

pub struct Session {
    dir: PathBuf,
    slot_dir: PathBuf,
    run_id: String,
    producer_id: String,
    role: String,
    limits: Limits,
    lock: Option<SlotLock>,
    file: Option<File>,
    seg_no: u32,
    opened: Option<Instant>,
    opened_ms: u64,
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
}

impl Session {
    pub fn open(root: &Path, slot: &Slot, run_id: &str, producer_id: &str, role: &str, limits: Limits) -> io::Result<Self> {
        let slot_dir = super::identity::slot_dir(root, slot);
        let lock = SlotLock::acquire(&slot_dir)?;
        disk::seal_leftovers(&slot_dir)?;
        let dir = super::identity::producer_dir(root, slot, run_id, producer_id);
        fs::create_dir_all(&dir)?;
        let now = Instant::now();
        Ok(Self {
            dir,
            slot_dir,
            run_id: run_id.to_string(),
            producer_id: producer_id.to_string(),
            role: role.to_string(),
            limits,
            lock: Some(lock),
            file: None,
            seg_no: 0,
            opened: None,
            opened_ms: 0,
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
        })
    }

    pub fn push(&mut self, stamp: &str, rows: &str) -> io::Result<Pushed> {
        let (decoded, _) = super::frames::groups(stamp, rows);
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
            return Ok(Pushed { accepted: 0, dropped: 0 });
        }
        let slot_bytes = disk::tree_bytes(&self.slot_dir)?;
        if slot_bytes.saturating_add(self.buf.len() as u64).saturating_add(encoded.len() as u64) > self.limits.disk_cap {
            let dropped = super::parse::count_top(rows);
            self.dropped += dropped;
            return Ok(Pushed { accepted: 0, dropped });
        }
        self.buf.extend(encoded);
        self.pending_rows += count;
        Ok(Pushed { accepted: count, dropped: 0 })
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
            sha256: self.sha256.clone(),
            dropped: self.dropped,
        };
        drop(self.lock.take());
        Ok(done)
    }

    fn finish_open(&mut self) -> io::Result<()> {
        self.flush_buf()?;
        if self.file.is_some() {
            self.seal_current()?;
        }
        Ok(())
    }

    fn ensure_file(&mut self) -> io::Result<()> {
        if self.file.is_some() {
            return Ok(());
        }
        self.seg_no = next_seg(&self.dir);
        let path = self.dir.join(format!("{:06}.open", self.seg_no));
        let mut file = OpenOptions::new().create(true).truncate(true).read(true).write(true).open(&path)?;
        let opened_ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|duration| duration.as_millis() as u64).unwrap_or(0);
        let (offset_ms, rtt_ms) = super::clock::snapshot();
        let header = format::header_line(&self.run_id, &self.producer_id, &self.role, self.seg_no, opened_ms, offset_ms, rtt_ms);
        file.write_all(header.as_bytes())?;
        self.file = Some(file);
        self.opened = Some(Instant::now());
        self.opened_ms = opened_ms;
        self.segment_rows = 0;
        self.last_sync = Instant::now();
        Ok(())
    }

    fn flush_buf(&mut self) -> io::Result<()> {
        if self.buf.is_empty() {
            return Ok(());
        }
        let slot_bytes = disk::tree_bytes(&self.slot_dir)?;
        if slot_bytes.saturating_add(self.buf.len() as u64) > self.limits.disk_cap {
            self.dropped += self.pending_rows;
            self.pending_rows = 0;
            self.buf.clear();
            return Ok(());
        }
        self.ensure_file()?;
        let file = self.file.as_mut().unwrap();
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
        let bytes = fs::metadata(&sealed)?.len();
        let sha = format::hex(&format::sha256(&fs::read(&sealed)?));
        self.bytes += bytes;
        self.segments += 1;
        self.sha256 = sha;
        self.opened = None;
        self.segment_rows = 0;
        Ok(())
    }
}

fn next_seg(dir: &Path) -> u32 {
    let mut max = 0_u32;
    let Ok(entries) = fs::read_dir(dir) else { return 1 };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let stem = name.strip_suffix(".seg.gz").or_else(|| name.strip_suffix(".open"));
        let Some(stem) = stem else { continue };
        if stem.len() == 6 && stem.bytes().all(|byte| byte.is_ascii_digit()) {
            if let Ok(number) = stem.parse::<u32>() {
                max = max.max(number);
            }
        }
    }
    max + 1
}
