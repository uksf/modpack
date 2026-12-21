use std::collections::VecDeque;
use std::fs;
use std::io;
use std::path::Path;
use std::path::PathBuf;
use std::sync::Mutex;

pub use super::seal_file::{gzip_bound, seal_leftovers, seal_open};
#[cfg(test)]
pub use super::seal_file::{gunzip, salvage_open};

const CHANGES_KEPT: usize = 64;

struct Changes {
    generation: u64,
    recent: VecDeque<PathBuf>,
}

static CHANGES: Mutex<Changes> = Mutex::new(Changes { generation: 0, recent: VecDeque::new() });

pub fn usage_changed(path: &Path) {
    let mut changes = CHANGES.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    changes.generation += 1;
    changes.recent.push_back(path.to_path_buf());
    if changes.recent.len() > CHANGES_KEPT {
        changes.recent.pop_front();
    }
}

pub fn usage_current(domain: &Path, seen: u64) -> Result<u64, u64> {
    let changes = CHANGES.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let unseen = usize::try_from(changes.generation - seen).unwrap_or(usize::MAX);
    if unseen > changes.recent.len() || changes.recent.iter().rev().take(unseen).any(|path| path.starts_with(domain)) {
        return Err(changes.generation);
    }
    Ok(changes.generation)
}

#[cfg(test)]
thread_local! {
    pub static WALKS: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

#[derive(Debug)]
struct Inventory {
    path: PathBuf,
    source: io::Error,
}

impl std::fmt::Display for Inventory {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "inventory of {} failed: {}", self.path.display(), self.source)
    }
}

impl std::error::Error for Inventory {}

pub fn is_inventory(error: &io::Error) -> bool {
    error.get_ref().is_some_and(|inner| inner.is::<Inventory>())
}

pub fn as_inventory(path: &Path, error: io::Error) -> io::Error {
    if is_inventory(&error) { error } else { inventory(path, error) }
}

fn inventory(path: &Path, source: io::Error) -> io::Error {
    io::Error::new(source.kind(), Inventory { path: path.to_path_buf(), source })
}

pub fn absent(path: &Path) -> io::Result<bool> {
    match fs::metadata(path) {
        Ok(_) => Ok(false),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(true),
        Err(error) => Err(error),
    }
}

pub fn fsync_dir(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        fs::File::open(dir)?.sync_all()?;
    }
    #[cfg(not(unix))]
    {
        let _ = dir;
    }
    Ok(())
}

pub fn ensure_dir(path: &Path) -> io::Result<()> {
    if path.is_dir() {
        return Ok(());
    }
    if let Some(parent) = path.parent() && parent != path && !parent.as_os_str().is_empty() {
        ensure_dir(parent)?;
    }
    #[cfg(test)]
    super::retain::purge_tests::pause_creation(path);
    match fs::create_dir(path) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => return Ok(()),
        Err(error) => return Err(error),
    }
    if let Some(parent) = path.parent() {
        fsync_dir(parent)?;
    }
    fsync_dir(path)
}

pub fn through_last_newline(bytes: &[u8]) -> &[u8] {
    match bytes.iter().rposition(|byte| *byte == b'\n') {
        Some(index) => &bytes[..=index],
        None => &[],
    }
}

pub fn tree_bytes(dir: &Path) -> io::Result<u64> {
    #[cfg(test)]
    WALKS.with(|walks| walks.set(walks.get() + 1));
    match fs::metadata(dir) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(inventory(dir, error)),
        Ok(meta) if !meta.is_dir() => return Err(inventory(dir, io::Error::other("not a directory"))),
        Ok(_) => {}
    }
    let mut total = 0_u64;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(path) = stack.pop() {
        let entries = match super::layout::read_dir(&path) {
            Ok(entries) => entries,
            Err(error) => {
                super::layout::skipped(&path, &error);
                continue;
            }
        };
        for entry in entries {
            let entry = match entry {
                Ok(entry) => entry,
                Err(error) => {
                    super::layout::skipped(&path, &error);
                    continue;
                }
            };
            let kind = match entry.file_type() {
                Ok(kind) => kind,
                Err(error) => {
                    super::layout::skipped(&entry.path(), &error);
                    continue;
                }
            };
            if kind.is_dir() {
                stack.push(entry.path());
            } else if kind.is_file() {
                match entry.metadata() {
                    Ok(meta) => total = total.saturating_add(meta.len()),
                    Err(error) => super::layout::skipped(&entry.path(), &error),
                }
            }
        }
    }
    Ok(total)
}
