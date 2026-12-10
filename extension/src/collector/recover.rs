use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

static OWNED: Mutex<Vec<(PathBuf, Arc<DirLock>)>> = Mutex::new(Vec::new());

pub fn own(dir: &Path) -> io::Result<Arc<DirLock>> {
    let mut owned = OWNED.lock().unwrap_or_else(|error| error.into_inner());
    if let Some((_, lock)) = owned.iter().find(|(path, _)| path == dir) {
        if Arc::strong_count(lock) > 1 {
            return Err(io::Error::new(io::ErrorKind::WouldBlock, "spool already open"));
        }
        return Ok(Arc::clone(lock));
    }
    let lock = Arc::new(DirLock::try_acquire(dir)?.ok_or_else(|| io::Error::new(io::ErrorKind::WouldBlock, "spool locked"))?);
    owned.push((dir.to_path_buf(), Arc::clone(&lock)));
    Ok(lock)
}

pub fn is_owned(dir: &Path) -> bool {
    OWNED.lock().unwrap_or_else(|error| error.into_inner()).iter().any(|(path, _)| path == dir)
}

use super::format;
use super::frame;

pub struct DirLock {
    file: File,
}

impl DirLock {
    pub fn try_acquire(dir: &Path) -> io::Result<Option<Self>> {
        fs::create_dir_all(dir)?;
        let file = OpenOptions::new().create(true).read(true).write(true).open(dir.join("writer.lock"))?;
        if try_lock(&file)? { Ok(Some(Self { file })) } else { Ok(None) }
    }
}

impl Drop for DirLock {
    fn drop(&mut self) {
        let _ = unlock(&self.file);
    }
}

fn try_lock(file: &File) -> io::Result<bool> {
    match file.try_lock() {
        Ok(()) => Ok(true),
        Err(std::fs::TryLockError::WouldBlock) => Ok(false),
        Err(std::fs::TryLockError::Error(error)) => Err(error),
    }
}

fn unlock(file: &File) -> io::Result<()> {
    file.unlock()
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

pub fn note_seg(dir: &Path, number: u32) {
    let path = dir.join("segno");
    let current = fs::read_to_string(&path).ok().and_then(|text| text.trim().parse().ok()).unwrap_or(0);
    if number > current {
        let _ = fs::write(&path, number.to_string());
    }
}

pub fn next_seg(dir: &Path) -> u32 {
    let mut max = fs::read_to_string(dir.join("segno")).ok().and_then(|text| text.trim().parse().ok()).unwrap_or(0);
    let Ok(entries) = fs::read_dir(dir) else { return max + 1 };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let stem = name.split('.').next().unwrap_or("");
        if stem.len() == 6 {
            if let Ok(number) = stem.parse::<u32>() {
                max = max.max(number);
            }
        }
    }
    max + 1
}

fn quarantine(path: &Path) -> io::Result<PathBuf> {
    let root = path.parent().and_then(Path::parent).and_then(Path::parent).unwrap_or(path);
    let dest_dir = root.join("quarantine");
    fs::create_dir_all(&dest_dir)?;
    let dest = dest_dir.join(path.file_name().unwrap_or_default());
    fs::rename(path, &dest)?;
    Ok(dest)
}

fn count_rows(body: &[u8], block_start: usize) -> io::Result<u64> {
    let mut cursor = std::io::Cursor::new(&body[block_start..]);
    let mut rows = 0_u64;
    loop {
        let mut header = [0_u8; 8];
        if cursor.read_exact(&mut header).is_err() {
            break;
        }
        let len = u32::from_le_bytes(header[..4].try_into().unwrap()) as usize;
        let mut payload = vec![0_u8; len];
        if cursor.read_exact(&mut payload).is_err() {
            break;
        }
        let plain = format::decompress(&payload)?;
        rows += plain.split(|byte| *byte == b'\n').filter(|line| line.first() == Some(&b'R')).count() as u64;
    }
    Ok(rows)
}

pub fn recover_open(path: &Path) -> io::Result<PathBuf> {
    let mut file = OpenOptions::new().read(true).write(true).open(path)?;
    if format::read_header(&mut file).is_err() {
        drop(file);
        return quarantine(path);
    }
    let block_start = file.stream_position()?;
    let end = frame::valid_end(&mut file)?;
    file.set_len(end)?;
    file.seek(SeekFrom::Start(0))?;
    let mut body = vec![0_u8; end as usize];
    file.read_exact(&mut body)?;
    let rows = count_rows(&body, block_start as usize)?;
    let sha = format::sha256(&body);
    file.seek(SeekFrom::Start(end))?;
    format::write_footer(&mut file, rows, &sha, 1)?;
    file.sync_all()?;
    drop(file);
    let dest = path.with_extension("seg");
    fs::rename(path, &dest)?;
    if let Some(parent) = dest.parent() {
        fsync_dir(parent)?;
    }
    Ok(dest)
}

pub fn recover_dir(dir: &Path) -> io::Result<Vec<PathBuf>> {
    let mut sealed = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else { return Ok(sealed) };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().is_some_and(|ext| ext == "open") {
            sealed.push(recover_open(&path)?);
        }
    }
    Ok(sealed)
}

pub fn recover_tree(root: &Path, owned: &Path) -> io::Result<Vec<PathBuf>> {
    let mut sealed = Vec::new();
    let Ok(runs) = fs::read_dir(root) else { return Ok(sealed) };
    for run in runs.flatten() {
        if run.file_name() == "quarantine" || !run.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
            continue;
        }
        let Ok(producers) = fs::read_dir(run.path()) else { continue };
        for producer in producers.flatten() {
            let dir = producer.path();
            if !producer.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
                continue;
            }
            let _lock = if dir == owned {
                None
            } else {
                match DirLock::try_acquire(&dir)? {
                    Some(lock) => Some(lock),
                    None => continue,
                }
            };
            let Ok(entries) = fs::read_dir(&dir) else { continue };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().is_some_and(|ext| ext == "open") {
                    sealed.push(recover_open(&path)?);
                }
            }
        }
    }
    Ok(sealed)
}
