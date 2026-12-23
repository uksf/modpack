use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use flate2::{Compression, GzBuilder};
use sha2::{Digest, Sha256};

use super::disk::{absent, fsync_dir, through_last_newline};
use super::format;
use super::segno::Numbering;

pub struct Sealed {
    pub path: PathBuf,
    pub bytes: u64,
    pub sha256: String,
}

pub fn seal_leftovers(scope: &Path, numbering: &Numbering) -> io::Result<()> {
    let mut opens = Vec::new();
    collect_opens(scope, &mut opens)?;
    for path in opens {
        salvage_open(&path, numbering)?;
    }
    Ok(())
}

pub fn salvage_open(path: &Path, numbering: &Numbering) -> io::Result<Option<PathBuf>> {
    let sealed = publish_open(path, true, numbering)?;
    Ok(sealed.map(|item| item.path))
}

pub fn seal_open(open: &Path, numbering: &Numbering) -> io::Result<Sealed> {
    publish_open(open, false, numbering)?.ok_or_else(|| io::Error::other("empty segment"))
}

pub fn gzip_bound(bytes: u64) -> u64 {
    bytes + bytes / 1000 + 64
}

fn publish_open(open: &Path, drop_empty: bool, numbering: &Numbering) -> io::Result<Option<Sealed>> {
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
    let dest = seg_path(open)?;
    if absent(&dest)? {
        return write_gzip(kept, &dest, open, source_mtime).map(Some);
    }
    let published = fs::read(&dest)?;
    if gunzip(&published).is_ok_and(|plain| plain.starts_with(kept)) {
        super::owner::publication(|| remove_published(open))?;
        return Ok(Some(Sealed { path: dest, bytes: published.len() as u64, sha256: format::hex(&format::sha256(&published)) }));
    }
    let number = numbering.next(open)?;
    let moved = open.with_file_name(format!("{number:06}.seg.gz"));
    write_gzip(&renumbered(kept, number), &moved, open, source_mtime).map(Some)
}

fn renumbered(body: &[u8], number: u32) -> Vec<u8> {
    let end = body.iter().position(|byte| *byte == b'\n').map_or(body.len(), |index| index + 1);
    let Ok(header) = std::str::from_utf8(&body[..end]) else { return body.to_vec() };
    let mut fields: Vec<String> = header.trim_end_matches('\n').split('\t').map(str::to_string).collect();
    if fields.first().map(String::as_str) != Some("H") || fields.len() < 5 {
        return body.to_vec();
    }
    fields[4] = number.to_string();
    let mut out = fields.join("\t").into_bytes();
    out.push(b'\n');
    out.extend_from_slice(&body[end..]);
    out
}

fn write_gzip(bytes: &[u8], dest: &Path, open: &Path, mtime: Option<std::time::SystemTime>) -> io::Result<Sealed> {
    let tmp = dest.with_file_name(format!("{}.tmp", dest.file_name().and_then(|name| name.to_str()).unwrap_or("seg.gz")));
    let _ = fs::remove_file(&tmp);
    let written = gzip_bytes(bytes, &tmp).and_then(|hashed| {
        if let Some(mtime) = mtime {
            hashed.inner.set_modified(mtime)?;
        }
        hashed.inner.sync_all()?;
        Ok((hashed.bytes, hashed.hasher.finalize()))
    });
    let (size, digest) = match written {
        Ok(result) => result,
        Err(error) => {
            let _ = fs::remove_file(&tmp);
            return Err(error);
        }
    };
    let sealed = Sealed { path: dest.to_path_buf(), bytes: size, sha256: format::hex(&digest) };
    let published = super::owner::publication(|| {
        #[cfg(test)]
        barrier_fault(dest)?;
        super::publish::durable_rename(&tmp, dest)?;
        remove_published(open)
    });
    if let Err(error) = published {
        let _ = fs::remove_file(&tmp);
        return Err(error);
    }
    super::disk::usage_changed(dest);
    super::wake::signal();
    Ok(sealed)
}

fn remove_published(open: &Path) -> io::Result<()> {
    fs::remove_file(open)?;
    if let Some(Err(error)) = open.parent().map(fsync_dir) {
        log::warn!("telemetry removal of {} was not synced: {error}", open.display());
    }
    Ok(())
}

pub fn gunzip(bytes: &[u8]) -> io::Result<Vec<u8>> {
    let mut decoder = GzDecoder::new(bytes);
    let mut out = Vec::new();
    decoder.read_to_end(&mut out)?;
    Ok(out)
}

struct HashWriter<W> {
    inner: W,
    hasher: Sha256,
    bytes: u64,
}

impl<W: Write> Write for HashWriter<W> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let written = self.inner.write(buf)?;
        self.hasher.update(&buf[..written]);
        self.bytes += written as u64;
        Ok(written)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

fn gzip_bytes(bytes: &[u8], dest: &Path) -> io::Result<HashWriter<File>> {
    let output = HashWriter { inner: File::create(dest)?, hasher: Sha256::new(), bytes: 0 };
    let mut encoder = GzBuilder::new().mtime(0).operating_system(255).write(output, Compression::default());
    encoder.write_all(bytes)?;
    encoder.finish()
}

#[cfg(test)]
pub fn hold_recovery(dir: &Path) {
    let own = dir.join("hold-recovery");
    let parent = dir.parent().map(|parent| parent.join("hold-recovery"));
    while own.exists() || parent.as_ref().is_some_and(|flag| flag.exists()) {
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
}

#[cfg(test)]
fn barrier_fault(dest: &Path) -> io::Result<()> {
    let flag = dest.with_file_name("publish-fault");
    if flag.exists() {
        return Err(io::Error::other("publish barrier"));
    }
    Ok(())
}

fn seg_path(open: &Path) -> io::Result<PathBuf> {
    let name = open.file_name().and_then(|name| name.to_str()).ok_or_else(|| io::Error::other("bad name"))?;
    let stem = name.strip_suffix(".open").ok_or_else(|| io::Error::other("not open"))?;
    Ok(open.with_file_name(format!("{stem}.seg.gz")))
}

fn collect_opens(dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if absent(dir)? {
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
