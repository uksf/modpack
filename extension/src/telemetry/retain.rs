use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

const AGE: Duration = Duration::from_secs(30 * 24 * 60 * 60);

pub fn pass(root: &Path, slot_dir: &Path, cap: u64, now: SystemTime) -> io::Result<()> {
    let mut aged = Vec::new();
    collect_aged(slot_dir, now, &mut aged)?;
    for path in aged {
        move_to_quarantine(root, &path)?;
    }
    let rel = slot_dir.strip_prefix(root).unwrap_or(slot_dir);
    trim(&root.join("quarantine").join(rel), cap)
}

pub fn retire_released(slot_dir: &Path, keep: &Path) -> io::Result<()> {
    retire_tree(slot_dir, 3, keep)
}

pub fn retire_released_launch(launch_dir: &Path, keep: &Path) -> io::Result<()> {
    retire_tree(launch_dir, 2, keep)
}

fn retire_tree(root: &Path, depth: u8, keep: &Path) -> io::Result<()> {
    let mut dirs = Vec::new();
    collect_producer_dirs(root, depth, &mut dirs)?;
    for dir in dirs {
        if same_dir(keep, &dir) || pending_segment(&dir)? {
            continue;
        }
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

fn collect_producer_dirs(dir: &Path, depth: u8, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if super::disk::absent(dir)? {
        return Ok(());
    }
    if depth == 0 {
        let name = dir.file_name().and_then(|item| item.to_str()).unwrap_or("");
        if super::producer_id::integer_dir_name(name) {
            out.push(dir.to_path_buf());
        }
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            collect_producer_dirs(&entry.path(), depth - 1, out)?;
        }
    }
    Ok(())
}

fn collect_aged(dir: &Path, now: SystemTime, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if super::disk::absent(dir)? {
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if entry.file_type()?.is_dir() {
            collect_aged(&path, now, out)?;
            continue;
        }
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !name.ends_with(".seg.gz") {
            continue;
        }
        let modified = entry.metadata()?.modified().unwrap_or(now);
        if now.duration_since(modified).unwrap_or_default() >= AGE {
            out.push(path);
        }
    }
    Ok(())
}

fn move_to_quarantine(root: &Path, path: &Path) -> io::Result<()> {
    let rel = path.strip_prefix(root).unwrap_or(path);
    let dest = root.join("quarantine").join(rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    if dest.exists() {
        return Ok(());
    }
    fs::rename(path, &dest)
}

fn trim(dir: &Path, cap: u64) -> io::Result<()> {
    if !dir.exists() {
        return Ok(());
    }
    let mut files = Vec::new();
    collect_files(dir, &mut files)?;
    files.sort_by(|left, right| left.modified.cmp(&right.modified).then_with(|| left.path.cmp(&right.path)));
    let mut total = files.iter().fold(0_u64, |sum, file| sum.saturating_add(file.bytes));
    for file in files {
        if total <= cap {
            break;
        }
        fs::remove_file(&file.path)?;
        total = total.saturating_sub(file.bytes);
    }
    Ok(())
}

struct AgedFile {
    path: PathBuf,
    modified: SystemTime,
    bytes: u64,
}

fn collect_files(dir: &Path, out: &mut Vec<AgedFile>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if entry.file_type()?.is_dir() {
            collect_files(&path, out)?;
            continue;
        }
        let meta = entry.metadata()?;
        out.push(AgedFile {
            path,
            modified: meta.modified().unwrap_or(SystemTime::UNIX_EPOCH),
            bytes: meta.len(),
        });
    }
    Ok(())
}

pub fn reclaim_released(slot_dir: &Path, now: SystemTime) -> io::Result<()> {
    let Some(name) = slot_dir.file_name().and_then(|item| item.to_str()) else { return Ok(()) };
    if !host_slot(name) {
        return Ok(());
    }
    let Some(root) = spool_root(slot_dir) else { return Ok(()) };
    if super::disk::absent(slot_dir)? {
        return Ok(());
    }
    let mut launches = Vec::new();
    for entry in fs::read_dir(slot_dir)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            launches.push(entry.path());
        }
    }
    for launch in launches {
        reclaim_launch(&root, &launch, now)?;
    }
    Ok(())
}

fn host_slot(name: &str) -> bool {
    name == "dedi" || name.strip_prefix("hc-").is_some_and(|index| !index.is_empty() && index.bytes().all(|byte| byte.is_ascii_digit()))
}

fn spool_root(slot_dir: &Path) -> Option<PathBuf> {
    let v3 = slot_dir.parent()?.parent()?;
    if v3.file_name().is_some_and(|name| name == "v3") { v3.parent().map(|path| path.to_path_buf()) } else { None }
}

fn reclaim_launch(root: &Path, launch: &Path, now: SystemTime) -> io::Result<()> {
    let pending = pending_files(launch)?;
    if pending.is_empty() {
        return remove_tree(launch);
    }
    let newest = pending.iter().map(|(_, modified)| *modified).max().unwrap_or(now);
    if now.duration_since(newest).unwrap_or_default() < AGE {
        return Ok(());
    }
    for (path, _) in &pending {
        move_to_quarantine(root, path)?;
    }
    remove_tree(launch)
}

fn pending_files(dir: &Path) -> io::Result<Vec<(PathBuf, SystemTime)>> {
    let mut out = Vec::new();
    walk_pending(dir, &mut out)?;
    Ok(out)
}

fn walk_pending(dir: &Path, out: &mut Vec<(PathBuf, SystemTime)>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if entry.file_type()?.is_dir() {
            walk_pending(&path, out)?;
            continue;
        }
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.ends_with(".seg.gz") || name.ends_with(".open") {
            out.push((path, entry.metadata()?.modified().unwrap_or(SystemTime::UNIX_EPOCH)));
        }
    }
    Ok(())
}

fn remove_tree(path: &Path) -> io::Result<()> {
    match fs::remove_dir_all(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
#[path = "retain_tests.rs"]
mod tests;

#[cfg(test)]
pub fn set_age(path: &Path, age: Duration) -> io::Result<()> {
    let when = SystemTime::now().checked_sub(age).unwrap_or(SystemTime::UNIX_EPOCH);
    std::fs::File::options().write(true).open(path)?.set_modified(when)
}
