use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::Path;
use std::time::SystemTime;

pub fn durable_rename(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        move_write_through(from, to, false)
    }
    #[cfg(not(windows))]
    {
        fs::rename(from, to)?;
        if let Some(dir) = to.parent() {
            super::disk::fsync_dir(dir)?;
        }
        Ok(())
    }
}

pub fn create_exclusive(path: &Path) -> io::Result<File> {
    #[cfg(windows)]
    {
        let tmp = path.with_file_name(format!(".{}.creating", path.file_name().and_then(|name| name.to_str()).unwrap_or("open")));
        let _ = fs::remove_file(&tmp);
        let file = OpenOptions::new().create_new(true).read(true).write(true).open(&tmp)?;
        file.sync_all()?;
        drop(file);
        if let Err(error) = durable_rename(&tmp, path) {
            let _ = fs::remove_file(&tmp);
            return Err(error);
        }
        OpenOptions::new().read(true).write(true).open(path)
    }
    #[cfg(not(windows))]
    {
        let file = OpenOptions::new().create_new(true).read(true).write(true).open(path)?;
        file.sync_all()?;
        if let Some(dir) = path.parent() {
            super::disk::fsync_dir(dir)?;
        }
        Ok(file)
    }
}

pub fn finish_barrier(path: &Path) -> io::Result<()> {
    OpenOptions::new().read(true).write(true).open(path)?.sync_all()?;
    if let Some(dir) = path.parent() {
        super::disk::fsync_dir(dir)?;
    }
    Ok(())
}

pub fn set_mtime(path: &Path, mtime: SystemTime) -> io::Result<()> {
    File::options().write(true).open(path)?.set_modified(mtime)
}

pub fn durable_replace(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        move_write_through(from, to, true)
    }
    #[cfg(not(windows))]
    {
        durable_rename(from, to)
    }
}

#[cfg(windows)]
fn move_write_through(from: &Path, to: &Path, replace: bool) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH};
    let from_wide: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
    let to_wide: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
    let flags = if replace { MOVEFILE_WRITE_THROUGH | MOVEFILE_REPLACE_EXISTING } else { MOVEFILE_WRITE_THROUGH };
    unsafe { MoveFileExW(PCWSTR(from_wide.as_ptr()), PCWSTR(to_wide.as_ptr()), flags) }.map_err(|error| io::Error::other(error.to_string()))
}
