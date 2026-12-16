use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

use super::lock::SlotLock;

struct Held {
    slot_dir: PathBuf,
    _lock: SlotLock,
}

static HELD: Mutex<Option<Held>> = Mutex::new(None);
static ACTIVE: Mutex<Option<(u64, PathBuf)>> = Mutex::new(None);
static NEXT_ACTIVE: AtomicU64 = AtomicU64::new(1);
static UPLOADS_STOPPED: Mutex<bool> = Mutex::new(false);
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
}

pub fn stop_uploads() {
    *lock(&UPLOADS_STOPPED) = true;
}

pub fn resume_uploads() {
    *lock(&UPLOADS_STOPPED) = false;
}

#[cfg(test)]
static PUBLICATION_WAIT: Mutex<Option<(String, std::sync::mpsc::Sender<()>)>> = Mutex::new(None);

#[cfg(test)]
pub fn report_publication_wait(thread: &str, reached: std::sync::mpsc::Sender<()>) {
    *lock(&PUBLICATION_WAIT) = Some((thread.to_string(), reached));
}

#[cfg(test)]
fn reached_publication() {
    let mut waiting = lock(&PUBLICATION_WAIT);
    if waiting.as_ref().is_some_and(|(thread, _)| std::thread::current().name() == Some(thread.as_str())) {
        let _ = waiting.take().map(|(_, reached)| reached.send(()));
    }
}

pub fn publication<T>(action: impl FnOnce() -> T) -> T {
    #[cfg(test)]
    reached_publication();
    let _boundary = lock(&UPLOADS_STOPPED);
    action()
}

pub fn upload_phase<T>(action: impl FnOnce() -> T) -> Option<T> {
    let stopped = lock(&UPLOADS_STOPPED);
    if *stopped {
        return None;
    }
    Some(action())
}

pub fn adopt(slot_dir: PathBuf, file_lock: SlotLock) {
    *lock(&HELD) = Some(Held { slot_dir, _lock: file_lock });
}

#[cfg(test)]
pub fn release() {
    *lock(&HELD) = None;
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
