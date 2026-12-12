use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;

pub struct SlotLock {
    file: File,
}

impl SlotLock {
    pub fn acquire(slot_dir: &Path) -> io::Result<Self> {
        super::disk::ensure_dir(slot_dir)?;
        let file = OpenOptions::new().create(true).truncate(false).read(true).write(true).open(slot_dir.join("slot.lock"))?;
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
