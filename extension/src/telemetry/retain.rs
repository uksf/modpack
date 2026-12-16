use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const AGE: Duration = Duration::from_secs(3 * 24 * 60 * 60);
const TRASH: &str = ".removing";

pub fn remove_expired(root: &Path, keep: Option<&Path>, now: SystemTime) -> io::Result<()> {
    for dir in expired(root, now)? {
        if keep.is_some_and(|path| same_dir(path, &dir)) {
            continue;
        }
        remove_logged(&dir);
    }
    Ok(())
}

pub fn expired(root: &Path, now: SystemTime) -> io::Result<Vec<PathBuf>> {
    let mut found = Vec::new();
    for dir in super::layout::producers(root)? {
        #[cfg(test)]
        tests::walking(&dir);
        match is_expired(&dir, now) {
            Ok(true) => found.push(dir),
            Ok(false) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => log::warn!("client spool cleanup failed for {}: {error}", dir.display()),
        }
    }
    Ok(found)
}

pub fn sweep(root: &Path) {
    purge_leftovers(root);
    let expired = match expired(root, SystemTime::now()) {
        Ok(expired) => expired,
        Err(error) => {
            log::warn!("client spool cleanup failed: {error}");
            return;
        }
    };
    #[cfg(test)]
    tests::selected(root);
    for dir in expired {
        let Some(retired) = super::owner::upload_phase(|| super::owner::with_active(|keep| retire_if_still_expired(&dir, keep))) else { return };
        if let Some(trash) = retired {
            #[cfg(test)]
            let _purged = tests::purging(&dir);
            remove_logged(&trash);
        }
    }
}

fn retire_if_still_expired(dir: &Path, keep: Option<&Path>) -> Option<PathBuf> {
    if keep.is_some_and(|path| same_dir(path, dir)) {
        return None;
    }
    let retired = is_expired(dir, SystemTime::now()).and_then(|expired| if expired { to_trash(dir).map(Some) } else { Ok(None) });
    match retired {
        Ok(trash) => trash,
        Err(error) if error.kind() == io::ErrorKind::NotFound => None,
        Err(error) => {
            log::warn!("client spool cleanup failed for {}: {error}", dir.display());
            None
        }
    }
}

fn to_trash(dir: &Path) -> io::Result<PathBuf> {
    let name = dir.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    let trash = dir.with_file_name(format!("{name}.{stamp}{TRASH}"));
    fs::rename(dir, &trash)?;
    Ok(trash)
}

fn purge_leftovers(root: &Path) {
    let Ok(runs) = super::layout::read_dir(root) else { return };
    for run in runs.flatten().map(|entry| entry.path()).filter(|path| path.is_dir()) {
        let Ok(children) = super::layout::read_dir(&run) else { continue };
        for trash in children.flatten().map(|entry| entry.path()).filter(|path| is_trash(path)) {
            remove_logged(&trash);
        }
    }
}

fn is_trash(path: &Path) -> bool {
    path.is_dir() && path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.ends_with(TRASH))
}

fn remove_logged(dir: &Path) {
    if let Err(error) = remove(dir) && error.kind() != io::ErrorKind::NotFound {
        log::warn!("client spool cleanup failed for {}: {error}", dir.display());
    }
}

fn is_expired(dir: &Path, now: SystemTime) -> io::Result<bool> {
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
    Ok(now.duration_since(modified).unwrap_or_default() >= AGE)
}

fn remove(dir: &Path) -> io::Result<()> {
    super::disk::usage_changed(dir);
    fs::remove_dir_all(dir)?;
    if let Some(run) = dir.parent() {
        match fs::remove_dir(run) {
            Ok(()) => {},
            Err(error) if error.kind() == io::ErrorKind::DirectoryNotEmpty || error.kind() == io::ErrorKind::NotFound => {},
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

pub fn retire_released(base: &Path, keep: &Path) {
    let dirs = match super::layout::producers(base) {
        Ok(dirs) => dirs,
        Err(error) => {
            super::layout::skipped(base, &error);
            return;
        }
    };
    for dir in dirs {
        if let Err(error) = retire_folder(&dir, keep) {
            log::warn!("telemetry token retirement failed for {}: {error}", dir.display());
        }
    }
}

fn retire_folder(dir: &Path, keep: &Path) -> io::Result<()> {
    if !same_dir(keep, dir) && !pending_segment(dir)? {
        for name in ["upload.credential", "upload.token", "upload.url"] {
            let file = dir.join(name);
            if file.is_file() {
                fs::remove_file(file)?;
            }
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

#[cfg(test)]
#[path = "retain_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "retain_purge_tests.rs"]
mod purge_tests;

#[cfg(test)]
pub fn set_age(path: &Path, age: Duration) -> io::Result<()> {
    let when = SystemTime::now().checked_sub(age).unwrap_or(SystemTime::UNIX_EPOCH);
    std::fs::File::options().write(true).open(path)?.set_modified(when)
}
