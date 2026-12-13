use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

use super::lock::SlotLock;

struct Gate {
    stop: bool,
    busy: bool,
}

struct Held {
    slot_dir: PathBuf,
    _lock: SlotLock,
}

static HELD: Mutex<Option<Held>> = Mutex::new(None);
static ACTIVE: Mutex<Option<(u64, PathBuf)>> = Mutex::new(None);
static NEXT_ACTIVE: AtomicU64 = AtomicU64::new(1);
static GATE: Mutex<Gate> = Mutex::new(Gate { stop: true, busy: false });
static BOUND: AtomicBool = AtomicBool::new(false);

pub struct Active(u64);

impl Active {
    pub fn hold(dir: &Path) -> Self {
        let id = NEXT_ACTIVE.fetch_add(1, Ordering::Relaxed);
        *lock(&ACTIVE) = Some((id, dir.to_path_buf()));
        Active(id)
    }
}

impl Drop for Active {
    fn drop(&mut self) {
        let mut active = lock(&ACTIVE);
        if active.as_ref().is_some_and(|(id, _)| *id == self.0) {
            *active = None;
        }
    }
}

pub fn with_active<T>(action: impl FnOnce(Option<&Path>) -> T) -> T {
    let active = lock(&ACTIVE);
    action(active.as_ref().map(|(_, path)| path.as_path()))
}

pub fn owns(slot_dir: &Path) -> bool {
    lock(&HELD).as_ref().is_some_and(|held| held.slot_dir == slot_dir)
}

pub fn bind() {
    BOUND.store(true, Ordering::Release);
    lock(&GATE).stop = false;
}

pub fn adopt(slot_dir: PathBuf, file_lock: SlotLock) {
    *lock(&HELD) = Some(Held { slot_dir, _lock: file_lock });
}

#[cfg(test)]
pub fn release() {
    *lock(&HELD) = None;
}

pub fn begin_tick() -> bool {
    if !BOUND.load(Ordering::Acquire) {
        return false;
    }
    let mut gate = lock(&GATE);
    if gate.stop {
        return false;
    }
    gate.busy = true;
    true
}

pub fn end_tick() {
    lock(&GATE).busy = false;
}

#[cfg(test)]
pub fn maintenance_started() -> bool {
    BOUND.load(Ordering::Acquire)
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
#[path = "release_preserves_tests.rs"]
mod release_preserves_tests;
