use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

const MARK: &str = "seg.hwm";

pub fn allocate(dir: &Path) -> io::Result<u32> {
    let path = dir.join(MARK);
    let next = match read_mark(&path) {
        Ok(current) => checked_next(current)?,
        Err(error) if error.kind() == io::ErrorKind::NotFound => scan_next(dir)?,
        Err(error) => return Err(error),
    };
    write_mark(&path, next)?;
    Ok(next)
}

pub fn peek(dir: &Path) -> io::Result<u32> {
    let path = dir.join(MARK);
    match read_mark(&path) {
        Ok(current) => checked_next(current),
        Err(error) if error.kind() == io::ErrorKind::NotFound => scan_next(dir),
        Err(error) => Err(error),
    }
}

fn checked_next(current: u32) -> io::Result<u32> {
    current.checked_add(1).ok_or_else(|| io::Error::other("segment number overflow"))
}

fn scan_next(dir: &Path) -> io::Result<u32> {
    let mut max = 0_u32;
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let Some(stem) = name.strip_suffix(".seg.gz").or_else(|| name.strip_suffix(".open")) else { continue };
        if stem.len() == 6 && stem.bytes().all(|byte| byte.is_ascii_digit()) && let Ok(number) = stem.parse::<u32>() {
            max = max.max(number);
        }
    }
    checked_next(max)
}

fn read_mark(path: &Path) -> io::Result<u32> {
    let text = fs::read_to_string(path)?;
    let trimmed = text.trim();
    if trimmed.is_empty() || !trimmed.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(io::Error::other("bad segment mark"));
    }
    trimmed.parse::<u32>().map_err(|_| io::Error::other("bad segment mark"))
}

fn write_mark(path: &Path, number: u32) -> io::Result<()> {
    let tmp = path.with_file_name(format!("{MARK}.tmp"));
    let _ = fs::remove_file(&tmp);
    let mut file = File::create(&tmp)?;
    file.write_all(format!("{number}\n").as_bytes())?;
    file.sync_all()?;
    drop(file);
    if let Err(error) = super::publish::durable_replace(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(error);
    }
    Ok(())
}
