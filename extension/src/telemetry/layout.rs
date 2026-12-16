use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub fn producers(base: &Path) -> io::Result<Vec<PathBuf>> {
    let mut found = Vec::new();
    if super::disk::absent(base)? {
        return Ok(found);
    }
    for run in read_dir(base)? {
        let Some(run) = directory(run, base) else { continue };
        if !run.file_name().and_then(|name| name.to_str()).is_some_and(super::parse::safe_id) {
            continue;
        }
        let children = match read_dir(&run) {
            Ok(children) => children,
            Err(error) => {
                skipped(&run, &error);
                continue;
            }
        };
        for child in children {
            let Some(child) = directory(child, &run) else { continue };
            if child.file_name().and_then(|name| name.to_str()).is_some_and(super::producer_id::integer_dir_name) {
                found.push(child);
            }
        }
    }
    Ok(found)
}

pub fn files(dir: &Path) -> io::Result<Vec<fs::DirEntry>> {
    let mut found = Vec::new();
    for entry in read_dir(dir)? {
        match entry {
            Ok(entry) => found.push(entry),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    Ok(found)
}

pub fn read_dir(path: &Path) -> io::Result<fs::ReadDir> {
    #[cfg(test)]
    faults::check(path)?;
    fs::read_dir(path)
}

pub fn skipped(path: &Path, error: &io::Error) {
    static LOGGED: std::sync::Mutex<Vec<PathBuf>> = std::sync::Mutex::new(Vec::new());
    if error.kind() == io::ErrorKind::NotFound {
        return;
    }
    let mut logged = LOGGED.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if logged.iter().any(|seen| seen == path) {
        return;
    }
    logged.push(path.to_path_buf());
    drop(logged);
    log::warn!("telemetry spool skipped {}: {error}", path.display());
}

fn directory(entry: io::Result<fs::DirEntry>, parent: &Path) -> Option<PathBuf> {
    let entry = match entry {
        Ok(entry) => entry,
        Err(error) => {
            skipped(parent, &error);
            return None;
        }
    };
    match entry.file_type() {
        Ok(kind) if kind.is_dir() => Some(entry.path()),
        Ok(_) => None,
        Err(error) => {
            skipped(&entry.path(), &error);
            None
        }
    }
}

#[cfg(test)]
pub mod faults {
    use std::io;
    use std::path::{Path, PathBuf};
    use std::sync::Mutex;

    static DENIED: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
    static VANISH: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
    static VANISH_FILES: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

    pub fn deny(path: &Path) {
        DENIED.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).push(path.to_path_buf());
    }

    pub fn allow(path: &Path) {
        DENIED.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).retain(|item| item != path);
    }

    pub fn vanish(path: &Path) {
        VANISH.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).push(path.to_path_buf());
    }

    pub fn vanish_file_on_listing_its_folder(file: &Path) {
        VANISH_FILES.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).push(file.to_path_buf());
    }

    pub(super) fn check(path: &Path) -> io::Result<()> {
        VANISH_FILES.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).retain(|file| file.parent() != Some(path) || std::fs::remove_file(file).is_err());
        let mut vanish = VANISH.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(index) = vanish.iter().position(|item| item == path) {
            vanish.remove(index);
            std::fs::remove_dir_all(path)?;
        }
        drop(vanish);
        if DENIED.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).iter().any(|item| item == path) {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        Ok(())
    }
}
