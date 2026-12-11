use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

#[cfg(test)]
use std::io::Read;
#[cfg(test)]
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;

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
        for entry in fs::read_dir(&path)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            if kind.is_dir() {
                stack.push(entry.path());
            } else if kind.is_file() {
                total = total.saturating_add(entry.metadata()?.len());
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
    let dest = seg_path(path)?;
    if dest.exists() {
        fs::remove_file(path)?;
        return Ok(Some(dest));
    }
    let bytes = fs::read(path)?;
    let kept = through_last_newline(&bytes);
    if kept.is_empty() {
        fs::remove_file(path)?;
        return Ok(None);
    }
    if kept.len() != bytes.len() {
        let mut file = OpenOptions::new().write(true).truncate(true).open(path)?;
        file.write_all(kept)?;
        file.sync_all()?;
    }
    seal_open(path)?;
    Ok(Some(dest))
}

pub fn seal_open(open: &Path) -> io::Result<PathBuf> {
    let dest = seg_path(open)?;
    {
        let file = OpenOptions::new().read(true).write(true).open(open)?;
        file.sync_all()?;
    }
    let tmp = dest.with_file_name(format!("{}.tmp", dest.file_name().and_then(|name| name.to_str()).unwrap_or("seg.gz")));
    let _ = fs::remove_file(&tmp);
    if let Err(error) = gzip_file(open, &tmp) {
        let _ = fs::remove_file(&tmp);
        return Err(error);
    }
    fs::rename(&tmp, &dest)?;
    if let Some(dir) = dest.parent() {
        fsync_dir(dir)?;
    }
    fs::remove_file(open)?;
    Ok(dest)
}

#[cfg(test)]
pub fn gunzip(bytes: &[u8]) -> io::Result<Vec<u8>> {
    let mut decoder = GzDecoder::new(bytes);
    let mut out = Vec::new();
    decoder.read_to_end(&mut out)?;
    Ok(out)
}

fn gzip_file(src: &Path, dest: &Path) -> io::Result<()> {
    let mut input = File::open(src)?;
    let output = File::create(dest)?;
    let mut encoder = GzEncoder::new(output, Compression::default());
    io::copy(&mut input, &mut encoder)?;
    let output = encoder.finish()?;
    output.sync_all()?;
    Ok(())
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
        let kind = entry.file_type()?;
        if kind.is_dir() {
            collect_opens(&path, out)?;
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("open") {
            out.push(path);
        }
    }
    Ok(())
}
