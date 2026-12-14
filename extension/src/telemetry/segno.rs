use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const MARK: &str = "seg.hwm";
const WIRE: &str = "wire.hwm";
pub const MAX_SEG: u32 = 999_999;

#[derive(Debug)]
struct Overflow;

impl std::fmt::Display for Overflow {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("segment number overflow")
    }
}

impl std::error::Error for Overflow {}

pub fn is_overflow(error: &io::Error) -> bool {
    error.get_ref().is_some_and(|inner| inner.is::<Overflow>())
}

pub struct Numbering {
    pub slot_dir: PathBuf,
    pub launch: Option<String>,
}

impl Numbering {
    pub fn next(&self, open: &Path) -> io::Result<u32> {
        let producer_dir = open.parent().ok_or_else(|| io::Error::other("bad segment path"))?;
        let name = |path: &Path| path.file_name().and_then(|item| item.to_str()).map(str::to_string).ok_or_else(|| io::Error::other("bad segment path"));
        let producer = name(producer_dir)?;
        let run = name(producer_dir.parent().ok_or_else(|| io::Error::other("bad segment path"))?)?;
        allocate(&self.slot_dir, self.launch.as_deref(), &run, &producer)
    }

    #[cfg(test)]
    pub fn beside(open: &Path) -> Self {
        let slot_dir = open.ancestors().nth(3).map(Path::to_path_buf).unwrap_or_default();
        Self { slot_dir, launch: None }
    }
}

pub fn allocate(slot_dir: &Path, launch: Option<&str>, run: &str, producer: &str) -> io::Result<u32> {
    let next = peek(slot_dir, launch, run, producer)?;
    write_wire(slot_dir, run, producer, next)?;
    Ok(next)
}

pub fn peek(slot_dir: &Path, launch: Option<&str>, run: &str, producer: &str) -> io::Result<u32> {
    let marked = read_wire(slot_dir, run, producer)?;
    let scanned = scan_wire(slot_dir, launch, run, producer)?;
    checked_next(marked.unwrap_or(0).max(scanned))
}

pub fn parse_sealed_name(name: &str) -> Option<u32> {
    let stem = name.strip_suffix(".seg.gz")?;
    six_digits(stem)
}

fn checked_next(current: u32) -> io::Result<u32> {
    let next = current.checked_add(1).ok_or_else(|| io::Error::other(Overflow))?;
    if next > MAX_SEG {
        return Err(io::Error::other(Overflow));
    }
    Ok(next)
}

fn six_digits(stem: &str) -> Option<u32> {
    if stem.len() == 6 && stem.bytes().all(|byte| byte.is_ascii_digit()) { stem.parse().ok() } else { None }
}

fn scan_wire(slot_dir: &Path, launch: Option<&str>, run: &str, producer: &str) -> io::Result<u32> {
    if let Some(name) = launch {
        return scan_producer(&slot_dir.join(name).join(run).join(producer));
    }
    scan_producer(&slot_dir.join(run).join(producer))
}

fn scan_producer(dir: &Path) -> io::Result<u32> {
    let mut max = match read_mark(&dir.join(MARK)) {
        Ok(number) => number,
        Err(error) if error.kind() == io::ErrorKind::NotFound => 0,
        Err(error) => return Err(error),
    };
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(max),
        Err(error) => return Err(error),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let stem = name.strip_suffix(".seg.gz").or_else(|| name.strip_suffix(".open"));
        if let Some(number) = stem.and_then(six_digits) {
            max = max.max(number);
        }
    }
    Ok(max)
}

fn read_wire(slot_dir: &Path, run: &str, producer: &str) -> io::Result<Option<u32>> {
    let path = slot_dir.join(WIRE);
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    let mut found = None;
    for line in text.lines() {
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split('\t');
        let (Some(row_run), Some(row_producer), Some(number), None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
            return Err(io::Error::other("bad segment mark"));
        };
        if row_run == run && row_producer == producer {
            found = Some(parse_mark(number)?);
        }
    }
    Ok(found)
}

fn write_wire(slot_dir: &Path, run: &str, producer: &str, number: u32) -> io::Result<()> {
    super::disk::ensure_dir(slot_dir)?;
    let path = slot_dir.join(WIRE);
    let mut lines = match fs::read_to_string(&path) {
        Ok(text) => text.lines().filter(|line| !line.is_empty()).map(str::to_string).collect::<Vec<_>>(),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Vec::new(),
        Err(error) => return Err(error),
    };
    let prefix = format!("{run}\t{producer}\t");
    lines.retain(|line| !line.starts_with(&prefix));
    lines.push(format!("{prefix}{number}"));
    lines.sort();
    let tmp = path.with_file_name(format!("{WIRE}.tmp"));
    write_atomic(&tmp, &path, &lines)
}

fn write_atomic(tmp: &Path, path: &Path, lines: &[String]) -> io::Result<()> {
    let _ = fs::remove_file(tmp);
    let mut file = File::create(tmp)?;
    for line in lines {
        file.write_all(line.as_bytes())?;
        file.write_all(b"\n")?;
    }
    file.sync_all()?;
    drop(file);
    if let Err(error) = super::publish::durable_replace(tmp, path) {
        let _ = fs::remove_file(tmp);
        return Err(error);
    }
    Ok(())
}

fn read_mark(path: &Path) -> io::Result<u32> {
    let text = fs::read_to_string(path)?;
    parse_mark(text.trim())
}

fn parse_mark(text: &str) -> io::Result<u32> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(io::Error::other("bad segment mark"));
    }
    text.parse::<u32>().map_err(|_| io::Error::other("bad segment mark"))
}
