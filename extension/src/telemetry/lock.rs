use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;

pub struct SlotLock {
    file: File,
}

impl SlotLock {
    pub fn acquire(slot_dir: &Path) -> io::Result<Self> {
        super::disk::ensure_dir(slot_dir)?;
        Self::lock_file(OpenOptions::new().create(true).truncate(false).read(true).write(true).open(slot_dir.join("slot.lock"))?)
    }

    pub fn try_existing(slot_dir: &Path) -> io::Result<Option<Self>> {
        let path = slot_dir.join("slot.lock");
        if !path.is_file() {
            return Ok(None);
        }
        Self::lock_file(OpenOptions::new().read(true).write(true).open(path)?).map(Some)
    }

    fn lock_file(file: File) -> io::Result<Self> {
        match file.try_lock() {
            Ok(()) => Ok(Self { file }),
            Err(std::fs::TryLockError::WouldBlock) => Err(io::Error::new(io::ErrorKind::WouldBlock, "slot locked")),
            Err(std::fs::TryLockError::Error(error)) => Err(error),
        }
    }
}

impl Drop for SlotLock {
    fn drop(&mut self) {
        let _ = self.file.unlock();
    }
}
