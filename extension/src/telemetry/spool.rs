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
    pub(in crate::telemetry::spool) segment_rows: u64,
    pub(in crate::telemetry::spool) rows: u64,
    pub(in crate::telemetry::spool) bytes: u64,
    pub(in crate::telemetry::spool) segments: u64,
    pub(in crate::telemetry::spool) dropped: u64,
    pub(in crate::telemetry::spool) sha256: String,
    pub(in crate::telemetry::spool) planned_header: Option<String>,
    pub(in crate::telemetry::spool) deferred: Vec<(String, String)>,
}

impl Session {
    pub fn open(root: &Path, slot: &Slot, run_id: &str, producer_id: &str, role: &str, limits: Limits) -> io::Result<Self> {
        let slot_dir = super::identity::slot_dir(root, slot);
        let lock = if super::owner::owns(&slot_dir) { None } else { Some(SlotLock::acquire(&slot_dir)?) };
        let launch_dir = super::identity::launch_dir(root, slot);
        let cap_dir = if role == "client" { slot_dir.clone() } else { launch_dir.clone() };
        let scope = if role == "client" { &slot_dir } else { &launch_dir };
        let dir = super::identity::producer_dir(root, slot, run_id, producer_id);
        if role == "client" {
            if let Err(error) = super::retain::remove_expired(root, Some(&dir), std::time::SystemTime::now()) {
                log::warn!("client spool cleanup failed: {error}");
            }
            let mut dirs = Vec::new();
            super::retain::collect_client_dirs(root, &mut dirs);
            for producer in dirs {
                if let Err(error) = disk::seal_leftovers(&producer) {
                    log::warn!("client spool recovery failed for {}: {error}", producer.display());
                }
            }
        } else {
            disk::seal_leftovers(scope)?;
        }
        disk::ensure_dir(&dir)?;
        if role == "client" {
            super::retain::retire_released(&slot_dir, &dir);
        } else {
            super::retain::retire_released_launch(&launch_dir, &dir)?;
        }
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
            segment_rows: 0,
            rows: 0,
            bytes: 0,
            segments: 0,
            dropped: 0,
            sha256: String::new(),
            planned_header: None,
            deferred: Vec::new(),
        })
    }

    pub fn take_lock(&mut self) -> Option<SlotLock> {
        self.lock.take()
    }

    pub fn slot_dir(&self) -> &Path {
        &self.slot_dir
    }

    pub(super) fn capacity_bytes(&self) -> io::Result<u64> {
        if self.role != "client" {
            return disk::tree_bytes(&self.cap_dir);
        }
        let mut dirs = Vec::new();
        super::retain::collect_producer_dirs(&self.cap_dir, 2, &mut dirs).map_err(disk::as_inventory)?;
        dirs.iter().try_fold(0_u64, |total, dir| Ok(total.saturating_add(disk::tree_bytes(dir)?)))
    }

    pub(super) fn scan_launch(&self) -> Option<&str> {
        if self.role == "client" { None } else { Some(self.launch.as_str()) }
    }
}

#[cfg(test)]
pub use write::fail_next_body_write;
