use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

#[cfg(test)]
use std::io::Read;
#[cfg(test)]
use flate2::read::GzDecoder;
use flate2::{Compression, GzBuilder};

use super::format;

pub struct Sealed {
    pub path: PathBuf,
    pub bytes: u64,
    pub sha256: String,
}

#[derive(Debug)]
struct Inventory;

impl std::fmt::Display for Inventory {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("inventory")
    }
}

impl std::error::Error for Inventory {}

pub fn is_inventory(error: &io::Error) -> bool {
    error.get_ref().is_some_and(|inner| inner.is::<Inventory>())
}

fn inventory(error: io::Error) -> io::Error {
    io::Error::new(error.kind(), Inventory)
}

pub fn fsync_dir(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        File::open(dir)?.sync_all()?;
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
    if !dir.exists() {
        return Ok(0);
    }
    let mut total = 0_u64;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(path) = stack.pop() {
        let entries = fs::read_dir(&path).map_err(inventory)?;
        for entry in entries {
            let entry = match entry {
                Ok(entry) => entry,
                Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
                Err(error) => return Err(inventory(error)),
            };
            let kind = match entry.file_type() {
                Ok(kind) => kind,
                Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
                Err(error) => return Err(inventory(error)),
            };
            if kind.is_dir() {
                stack.push(entry.path());
            } else if kind.is_file() {
                match entry.metadata() {
                    Ok(meta) => total = total.saturating_add(meta.len()),
                    Err(error) if error.kind() == io::ErrorKind::NotFound => {}
                    Err(error) => return Err(inventory(error)),
                }
            }
        }
    }
    Ok(total)
}

pub fn seal_leftovers(slot_dir: &Path) -> io::Result<()> {
    let mut opens = Vec::new();
    collect_opens(slot_dir, &mut opens)?;
    for path in opens {
        salvage_open(&path)?;
    }
    Ok(())
}

pub fn salvage_open(path: &Path) -> io::Result<Option<PathBuf>> {
    let sealed = publish_open(path, true)?;
    Ok(sealed.map(|item| item.path))
}

pub fn seal_open(open: &Path) -> io::Result<Sealed> {
    publish_open(open, false)?.ok_or_else(|| io::Error::other("empty segment"))
}

fn publish_open(open: &Path, drop_empty: bool) -> io::Result<Option<Sealed>> {
    let dest = seg_path(open)?;
    if dest.exists() {
        super::publish::finish_barrier(&dest)?;
        let sealed = sealed_from(&dest)?;
        fs::remove_file(open)?;
        return Ok(Some(sealed));
    }
    let source_mtime = fs::metadata(open)?.modified().ok();
    let raw = fs::read(open)?;
    let kept = through_last_newline(&raw);
    if kept.is_empty() {
        if drop_empty {
            fs::remove_file(open)?;
            return Ok(None);
        }
        return Err(io::Error::other("empty segment"));
    }
    let tmp = temp_for(&dest);
    let _ = fs::remove_file(&tmp);
    if let Err(error) = gzip_bytes(kept, &tmp) {
        let _ = fs::remove_file(&tmp);
        return Err(error);
    }
    if let Some(mtime) = source_mtime {
        super::publish::set_mtime(&tmp, mtime)?;
    }
    let sealed = sealed_from(&tmp)?;
    if let Err(error) = super::publish::durable_rename(&tmp, &dest) {
        let _ = fs::remove_file(&tmp);
        return Err(error);
    }
    super::publish::finish_barrier(&dest)?;
    fs::remove_file(open)?;
    Ok(Some(Sealed { path: dest, ..sealed }))
}

fn sealed_from(path: &Path) -> io::Result<Sealed> {
    let bytes = fs::read(path)?;
    Ok(Sealed { path: path.to_path_buf(), bytes: bytes.len() as u64, sha256: format::hex(&format::sha256(&bytes)) })
}

#[cfg(test)]
pub fn gunzip(bytes: &[u8]) -> io::Result<Vec<u8>> {
    let mut decoder = GzDecoder::new(bytes);
    let mut out = Vec::new();
    decoder.read_to_end(&mut out)?;
    Ok(out)
}

fn gzip_bytes(bytes: &[u8], dest: &Path) -> io::Result<()> {
    let output = File::create(dest)?;
    let mut encoder = GzBuilder::new().mtime(0).write(output, Compression::default());
    encoder.write_all(bytes)?;
    let output = encoder.finish()?;
    output.sync_all()?;
    Ok(())
}

fn temp_for(dest: &Path) -> PathBuf {
    dest.with_file_name(format!("{}.tmp", dest.file_name().and_then(|name| name.to_str()).unwrap_or("seg.gz")))
}

fn seg_path(open: &Path) -> io::Result<PathBuf> {
    let name = open.file_name().and_then(|name| name.to_str()).ok_or_else(|| io::Error::other("bad name"))?;
    let stem = name.strip_suffix(".open").ok_or_else(|| io::Error::other("not open"))?;
    Ok(open.with_file_name(format!("{stem}.seg.gz")))
}

fn collect_opens(dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if entry.file_type()?.is_dir() {
            collect_opens(&path, out)?;
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("open") {
            out.push(path);
        }
    }
    Ok(())
}
