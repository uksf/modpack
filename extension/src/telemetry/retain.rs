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
    trim(&root.join("quarantine").join(rel), cap)?;
    retire_tokens(slot_dir)
}

fn retire_tokens(slot_dir: &Path) -> io::Result<()> {
    let active = super::owner::active_producer();
    let mut dirs = Vec::new();
    collect_producer_dirs(slot_dir, &mut dirs)?;
    for dir in dirs {
        if active.as_ref().is_some_and(|live| same_dir(live, &dir)) || pending_segment(&dir)? {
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

fn collect_producer_dirs(slot_dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if super::disk::absent(slot_dir)? {
        return Ok(());
    }
    for launch in fs::read_dir(slot_dir)? {
        let launch = launch?;
        if !launch.file_type()?.is_dir() {
            continue;
        }
        for run in fs::read_dir(launch.path())? {
            let run = run?;
            if !run.file_type()?.is_dir() {
                continue;
            }
            for producer in fs::read_dir(run.path())? {
                let producer = producer?;
                let name = producer.file_name();
                let name = name.to_string_lossy();
                if producer.file_type()?.is_dir() && super::producer_id::integer_dir_name(&name) {
                    out.push(producer.path());
                }
            }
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

#[cfg(test)]
#[path = "retain_tests.rs"]
mod tests;

#[cfg(test)]
pub fn set_age(path: &Path, age: Duration) -> io::Result<()> {
    let when = SystemTime::now().checked_sub(age).unwrap_or(SystemTime::UNIX_EPOCH);
    std::fs::File::options().write(true).open(path)?.set_modified(when)
}
