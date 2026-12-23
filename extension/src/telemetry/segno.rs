use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const WIRE: &str = "wire.hwm";
const MAX_SEG: u32 = 999_999;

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
    let ledger = read_ledger(slot_dir)?;
    let marked = marked(&ledger, run, producer)?;
    let scanned = scan_wire(slot_dir, launch, run, producer)?;
    let next = checked_next(marked.unwrap_or(0).max(scanned))?;
    write_wire(slot_dir, &ledger, run, producer, next)?;
    Ok(next)
}

pub fn parse_sealed_name(name: &str) -> Option<u32> {
    let stem = name.strip_suffix(".seg.gz")?;
    six_digits(stem)
}

fn checked_next(current: u32) -> io::Result<u32> {
    if current >= MAX_SEG {
        return Err(io::Error::other(format!("segment number after {current} is above {MAX_SEG}")));
    }
    Ok(current + 1)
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
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(error),
    };
    let mut max = 0;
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

fn read_ledger(slot_dir: &Path) -> io::Result<String> {
    match fs::read_to_string(slot_dir.join(WIRE)) {
        Ok(text) => Ok(text),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        Err(error) => Err(error),
    }
}

fn marked(ledger: &str, run: &str, producer: &str) -> io::Result<Option<u32>> {
    let mut found = None;
    for line in ledger.lines() {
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

fn write_wire(slot_dir: &Path, ledger: &str, run: &str, producer: &str, number: u32) -> io::Result<()> {
    super::disk::ensure_dir(slot_dir)?;
    let path = slot_dir.join(WIRE);
    let prefix = format!("{run}\t{producer}\t");
    let mut text = String::with_capacity(ledger.len() + prefix.len() + 8);
    for line in ledger.lines().filter(|line| !line.is_empty() && !line.starts_with(&prefix)) {
        text.push_str(line);
        text.push('\n');
    }
    text.push_str(&format!("{prefix}{number}\n"));
    let tmp = path.with_file_name(format!("{WIRE}.tmp"));
    write_atomic(&tmp, &path, text.as_bytes())
}

fn write_atomic(tmp: &Path, path: &Path, bytes: &[u8]) -> io::Result<()> {
    let _ = fs::remove_file(tmp);
    let mut file = File::create(tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    if let Err(error) = super::publish::durable_replace(tmp, path) {
        let _ = fs::remove_file(tmp);
        return Err(error);
    }
    Ok(())
}

fn parse_mark(text: &str) -> io::Result<u32> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(io::Error::other("bad segment mark"));
    }
    text.parse::<u32>().map_err(|_| io::Error::other("bad segment mark"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allocation_rewrites_only_its_own_ledger_line() {
        let root = crate::test_dir::TestDir::new("uksf-segno-ledger");
        fs::write(root.join(WIRE), "run0\t1\t7\nrun1\t1\t3\nrun2\t5\t9\n").unwrap();
        assert_eq!(allocate(&root, None, "run1", "1").unwrap(), 4);
        assert_eq!(fs::read_to_string(root.join(WIRE)).unwrap(), "run0\t1\t7\nrun2\t5\t9\nrun1\t1\t4\n");
    }
}
