use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

const AGE: Duration = Duration::from_secs(3 * 24 * 60 * 60);

pub fn remove_expired(root: &Path, keep: Option<&Path>, now: SystemTime) -> io::Result<()> {
    let mut dirs = Vec::new();
    if super::disk::absent(root)? {
        return Ok(());
    }
    for entry in fs::read_dir(root)? {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => {
                log::warn!("client spool cleanup scan failed: {error}");
                continue;
            }
        };
        if matches!(entry.file_name().to_str(), Some("v3" | "quarantine")) {
            continue;
        }
        match entry.file_type() {
            Ok(kind) if !kind.is_dir() => continue,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => {
                log::warn!("client spool cleanup scan failed for {}: {error}", entry.path().display());
                continue;
            }
            Ok(_) => {}
        }
        if let Err(error) = collect_producer_dirs(&entry.path(), 1, &mut dirs) && error.kind() != io::ErrorKind::NotFound {
            log::warn!("client spool cleanup scan failed for {}: {error}", entry.path().display());
        }
    }
    for dir in dirs {
        if keep.is_some_and(|path| same_dir(path, &dir)) {
            continue;
        }
        if let Err(error) = expire_folder(&dir, now) && error.kind() != io::ErrorKind::NotFound {
            log::warn!("client spool cleanup failed for {}: {error}", dir.display());
        }
    }
    Ok(())
}

fn expire_folder(dir: &Path, now: SystemTime) -> io::Result<()> {
    let mut newest = None;
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        #[cfg(test)]
        tests::delete_during_scan(&entry.path());
        let metadata = match fs::metadata(entry.path()) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        if metadata.is_file() {
            let modified = metadata.modified()?;
            newest = Some(newest.map_or(modified, |previous: SystemTime| previous.max(modified)));
        }
    }
    let modified = match newest {
        Some(modified) => modified,
        None => fs::metadata(dir)?.modified()?,
    };
    if now.duration_since(modified).unwrap_or_default() >= AGE {
        fs::remove_dir_all(dir)?;
        if let Some(run) = dir.parent() {
            match fs::remove_dir(run) {
                Ok(()) => {},
                Err(error) if error.kind() == io::ErrorKind::DirectoryNotEmpty || error.kind() == io::ErrorKind::NotFound => {},
                Err(error) => return Err(error),
            }
        }
    }
    Ok(())
}

pub fn retire_released(slot_dir: &Path, keep: &Path) {
    let mut dirs = Vec::new();
    collect_client_dirs(slot_dir, &mut dirs);
    for dir in dirs {
        if let Err(error) = retire_folder(&dir, keep) {
            log::warn!("client spool retirement failed for {}: {error}", dir.display());
        }
    }
}

pub fn retire_released_launch(launch_dir: &Path, keep: &Path) -> io::Result<()> {
    retire_tree(launch_dir, 2, keep)
}

fn retire_tree(root: &Path, depth: u8, keep: &Path) -> io::Result<()> {
    let mut dirs = Vec::new();
    collect_producer_dirs(root, depth, &mut dirs)?;
    for dir in dirs {
        retire_folder(&dir, keep)?;
    }
    Ok(())
}

fn retire_folder(dir: &Path, keep: &Path) -> io::Result<()> {
    if !same_dir(keep, dir) && !pending_segment(dir)? {
        let token = dir.join("upload.token");
        if token.is_file() {
            fs::remove_file(token)?;
        }
    }
    Ok(())
}

fn pending_segment(dir: &Path) -> io::Result<bool> {
    for entry in fs::read_dir(dir)? {
        let name = entry?.file_name();
        let name = name.to_string_lossy();
        if name.ends_with(".seg.gz") || name.ends_with(".open") {
            return Ok(true);
        }
    }
    Ok(false)
}

fn same_dir(left: &Path, right: &Path) -> bool {
    if left == right {
        return true;
    }
    match (fs::canonicalize(left), fs::canonicalize(right)) {
        (Ok(left), Ok(right)) => left == right,
        _ => false,
    }
}

pub(super) fn collect_client_dirs(root: &Path, out: &mut Vec<PathBuf>) {
    collect_client_tree(root, 2, out);
}

fn collect_client_tree(dir: &Path, depth: u8, out: &mut Vec<PathBuf>) {
    if depth == 0 {
        if dir.file_name().and_then(|name| name.to_str()).is_some_and(super::producer_id::integer_dir_name) {
            out.push(dir.to_path_buf());
        }
        return;
    }
    #[cfg(test)]
    if let Err(error) = tests::scan_fault(dir) {
        log::warn!("client spool scan failed for {}: {error}", dir.display());
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) => {
            log::warn!("client spool scan failed for {}: {error}", dir.display());
            return;
        }
    };
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                log::warn!("client spool scan failed: {error}");
                continue;
            }
        };
        if depth == 2 && matches!(entry.file_name().to_str(), Some("v3" | "quarantine")) {
            continue;
        }
        let path = entry.path();
        match entry.file_type() {
            Ok(kind) if kind.is_dir() => collect_client_tree(&path, depth - 1, out),
            Ok(_) => {}
            Err(error) => log::warn!("client spool scan failed for {}: {error}", path.display()),
        }
    }
}

pub(super) fn collect_producer_dirs(dir: &Path, depth: u8, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if super::disk::absent(dir)? {
        return Ok(());
    }
    #[cfg(test)]
    tests::scan_fault(dir)?;
    if depth == 0 {
        let name = dir.file_name().and_then(|item| item.to_str()).unwrap_or("");
        if super::producer_id::integer_dir_name(name) {
            out.push(dir.to_path_buf());
        }
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if depth == 2 && matches!(entry.file_name().to_str(), Some("v3" | "quarantine")) {
            continue;
        }
        if entry.file_type()?.is_dir() {
            collect_producer_dirs(&entry.path(), depth - 1, out)?;
        }
    }
    Ok(())
}

#[cfg(test)]
#[path = "retain_tests.rs"]
mod tests;

#[cfg(test)]
pub fn set_age(path: &Path, age: Duration) -> io::Result<()> {
    let when = SystemTime::now().checked_sub(age).unwrap_or(SystemTime::UNIX_EPOCH);
    std::fs::File::options().write(true).open(path)?.set_modified(when)
}
