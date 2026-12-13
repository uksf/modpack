use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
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
static ACTIVE: Mutex<Option<PathBuf>> = Mutex::new(None);
static GATE: Mutex<Gate> = Mutex::new(Gate { stop: true, busy: false });
static BOUND: AtomicBool = AtomicBool::new(false);

pub struct Active;

impl Active {
    pub fn hold(dir: &Path) -> Self {
        *lock(&ACTIVE) = Some(dir.to_path_buf());
        Active
    }
}

impl Drop for Active {
    fn drop(&mut self) {
        *lock(&ACTIVE) = None;
    }
}

pub fn with_active<T>(action: impl FnOnce(Option<&Path>) -> T) -> T {
    let active = lock(&ACTIVE);
    action(active.as_deref())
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
