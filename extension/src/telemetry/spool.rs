use std::collections::VecDeque;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Instant;

use super::disk;
use super::identity::Slot;
use super::lock::SlotLock;
pub use super::spool_types::Limits;

#[path = "spool_seal.rs"]
mod seal;
#[path = "spool_push.rs"]
mod push;
#[path = "spool_write.rs"]
mod write;

pub(in crate::telemetry::spool) struct Unsealed {
    open: PathBuf,
    rows: u64,
}

pub struct Session {
    pub(in crate::telemetry::spool) dir: PathBuf,
    pub(in crate::telemetry::spool) slot_dir: PathBuf,
    pub(in crate::telemetry::spool) cap_dir: PathBuf,
    pub(in crate::telemetry::spool) launch: String,
    pub(in crate::telemetry::spool) run_id: String,
    pub(in crate::telemetry::spool) producer_id: String,
    pub(in crate::telemetry::spool) role: String,
    pub(in crate::telemetry::spool) limits: Limits,
    lock: Option<SlotLock>,
    pub(in crate::telemetry::spool) file: Option<std::fs::File>,
    pub(in crate::telemetry::spool) seg_no: u32,
    pub(in crate::telemetry::spool) opened: Option<Instant>,
    pub(in crate::telemetry::spool) last_block: Instant,
    pub(in crate::telemetry::spool) last_sync: Instant,
    pub(in crate::telemetry::spool) buf: Vec<u8>,
    pub(in crate::telemetry::spool) pending_rows: u64,
    pub(in crate::telemetry::spool) rows: u64,
    pub(in crate::telemetry::spool) bytes: u64,
    pub(in crate::telemetry::spool) segments: u64,
    pub(in crate::telemetry::spool) dropped: u64,
    pub(in crate::telemetry::spool) sha256: String,
    pub(in crate::telemetry::spool) planned_header: Option<String>,
    pub(in crate::telemetry::spool) deferred: VecDeque<(String, String)>,
    pub(in crate::telemetry::spool) numbering: super::segno::Numbering,
    pub(in crate::telemetry::spool) open_bytes: u64,
    pub(in crate::telemetry::spool) used: Option<(u64, u64)>,
    pub(in crate::telemetry::spool) unsealed: Option<Unsealed>,
    pub(in crate::telemetry::spool) reserved: Option<u32>,
    pub(in crate::telemetry::spool) rows_before_segment: u64,
}

impl Session {
    pub fn open(root: &Path, slot: &Slot, run_id: &str, producer_id: &str, role: &str, limits: Limits) -> io::Result<Self> {
        let slot_dir = super::identity::slot_dir(root, slot);
        let lock = if super::owner::owns(&slot_dir) { None } else { Some(SlotLock::acquire(&slot_dir)?) };
        let launch_dir = super::identity::launch_dir(root, slot);
        let cap_dir = if role == "client" { slot_dir.clone() } else { launch_dir.clone() };
        let scope = if role == "client" { &slot_dir } else { &launch_dir };
        let dir = super::identity::producer_dir(root, slot, run_id, producer_id);
        let numbering = super::segno::Numbering { slot_dir: slot_dir.clone(), launch: if role == "client" { None } else { Some(slot.launch.clone()) } };
        if role == "client"
            && let Err(error) = super::retain::remove_expired(root, Some(&dir), std::time::SystemTime::now())
        {
            log::warn!("client spool cleanup failed: {error}");
        }
        #[cfg(test)]
        super::seal_file::hold_recovery(scope);
        for producer in super::layout::producers(scope)? {
            if let Err(error) = disk::seal_leftovers(&producer, &numbering) {
                log::warn!("telemetry spool recovery failed for {}: {error}", producer.display());
            }
        }
        disk::ensure_dir(&dir)?;
        super::retain::retire_released(scope, &dir);
        let now = Instant::now();
        Ok(Self {
            dir,
            slot_dir,
            cap_dir,
            launch: slot.launch.clone(),
            run_id: run_id.to_string(),
            producer_id: producer_id.to_string(),
            role: role.to_string(),
            limits,
            lock,
            file: None,
            seg_no: 0,
            opened: None,
            last_block: now,
            last_sync: now,
            buf: Vec::new(),
            pending_rows: 0,
            rows: 0,
            bytes: 0,
            segments: 0,
            dropped: 0,
            sha256: String::new(),
            planned_header: None,
            deferred: VecDeque::new(),
            numbering,
            open_bytes: 0,
            used: None,
            unsealed: None,
            reserved: None,
            rows_before_segment: 0,
        })
    }

    pub fn take_lock(&mut self) -> Option<SlotLock> {
        self.lock.take()
    }

    pub fn slot_dir(&self) -> &Path {
        &self.slot_dir
    }

    pub(super) fn admits(&mut self, adding: u64) -> io::Result<bool> {
        let used = self.capacity_bytes()?;
        let buffered = self.buf.len() as u64 + adding;
        let scratch = disk::gzip_bound(self.open_bytes + buffered);
        Ok(used.saturating_add(buffered).saturating_add(scratch) <= self.limits.disk_cap)
    }

    pub(super) fn note_written(&mut self, bytes: u64) {
        self.open_bytes += bytes;
        if let Some((used, _)) = self.used.as_mut() {
            *used += bytes;
        }
    }

    fn capacity_bytes(&mut self) -> io::Result<u64> {
        let generation = match self.used.map(|(used, seen)| (used, disk::usage_current(&self.cap_dir, seen))) {
            Some((used, Ok(generation))) => {
                self.used = Some((used, generation));
                return Ok(used);
            }
            Some((_, Err(generation))) => generation,
            None => disk::usage_current(&self.cap_dir, 0).unwrap_or_else(|generation| generation),
        };
        let used = if self.role == "client" {
            super::layout::producers(&self.cap_dir).map_err(|error| disk::as_inventory(&self.cap_dir, error))?.iter().fold(0_u64, |total, dir| total.saturating_add(disk::tree_bytes(dir).inspect_err(|error| super::layout::skipped(dir, error)).unwrap_or(0)))
        } else {
            disk::tree_bytes(&self.cap_dir)?
        };
        self.used = Some((used, generation));
        Ok(used)
    }

    pub(super) fn scan_launch(&self) -> Option<&str> {
        if self.role == "client" { None } else { Some(self.launch.as_str()) }
    }
}

#[cfg(test)]
pub use write::fail_next_body_write;
