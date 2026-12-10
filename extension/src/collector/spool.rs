use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use super::format::{self, Header, FLAG_LZ4};
use super::frame;
use super::recover::{self, DirLock};

pub struct Limits {
    pub max_bytes: u64,
    pub max_age: Duration,
    pub block_age: Duration,
    pub sync_age: Duration,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_bytes: 4 * 1024 * 1024,
            max_age: Duration::from_secs(60),
            block_age: Duration::from_millis(250),
            sync_age: Duration::from_secs(1),
        }
    }
}

#[derive(Clone)]
pub struct SegmentRecord {
    pub name: String,
    pub rows: u64,
    pub bytes: u64,
    pub sha256: String,
    pub recovered: bool,
    pub clock_offset_ms: i64,
    pub clock_rtt_ms: u32,
}

pub struct Manifest {
    pub rows: u64,
    pub bytes: u64,
    pub segments: Vec<SegmentRecord>,
    pub gaps: u64,
    pub sha256: String,
}

pub struct Session {
    dir: PathBuf,
    run_id: String,
    producer_id: String,
    role: String,
    limits: Limits,
    lock: Option<std::sync::Arc<DirLock>>,
    file: Option<File>,
    seg_no: u32,
    opened: Option<Instant>,
    last_block: Instant,
    last_sync: Instant,
    buf: Vec<u8>,
    pending_rows: u64,
    segment_rows: u64,
    segment_clock_offset_ms: i64,
    segment_clock_rtt_ms: u32,
    rows: u64,
    bytes: u64,
    gaps: u64,
    segments: Vec<SegmentRecord>,
}

impl Session {
    pub fn open(root: &Path, run_id: &str, producer_id: &str, role: &str, limits: Limits) -> io::Result<Self> {
        let dir = root.join(run_id).join(producer_id);
        let lock = recover::own(&dir)?;
        recover::recover_dir(&dir)?;
        let now = Instant::now();
        Ok(Self {
            dir,
            run_id: run_id.to_string(),
            producer_id: producer_id.to_string(),
            role: role.to_string(),
            limits,
            lock: Some(lock),
            file: None,
            seg_no: 0,
            opened: None,
            last_block: now,
            last_sync: now,
            buf: Vec::new(),
            pending_rows: 0,
            segment_rows: 0,
            segment_clock_offset_ms: 0,
            segment_clock_rtt_ms: 0,
            rows: 0,
            bytes: 0,
            gaps: 0,
            segments: Vec::new(),
        })
    }

    pub fn push(&mut self, stamp: &str, rows: &str) -> io::Result<u64> {
        let (decoded, gaps) = super::frames::groups(stamp, rows);
        self.gaps += gaps;
        let mut count = 0_u64;
        for group in decoded {
            if group.rows.is_empty() {
                continue;
            }
            self.buf.extend(format::encode_batch(&group.stamp, &group.rows));
            count += group.rows.len() as u64;
        }
        self.pending_rows += count;
        Ok(count)
    }

    pub fn cut(&mut self) -> io::Result<()> {
        if !self.buf.is_empty() {
            self.flush_block()?;
        }
        if self.file.is_some() {
            self.rotate(Instant::now(), false)?;
        }
        Ok(())
    }

    pub fn poll(&mut self, now: Instant) -> io::Result<()> {
        if !self.buf.is_empty() && (self.buf.len() >= 256 * 1024 || now.duration_since(self.last_block) >= self.limits.block_age) {
            self.flush_block()?;
        }
        self.rotate_if_needed(now)?;
        self.sync_if_needed(now)
    }

    pub fn snapshot(&self) -> (u64, u64, u64, u64) {
        (self.rows + self.pending_rows, self.bytes, self.segments.len() as u64, self.gaps)
    }

    pub fn seal(mut self, dropped: u64, max_arg: u64) -> io::Result<Manifest> {
        let now = Instant::now();
        if !self.buf.is_empty() {
            self.flush_block()?;
        }
        if self.file.is_some() {
            self.rotate(now, false)?;
        }
        let sha = format::sha256(self.segments.iter().map(|segment| segment.sha256.as_bytes()).collect::<Vec<_>>().concat().as_slice());
        let manifest = Manifest {
            rows: self.rows,
            bytes: self.bytes,
            segments: self.segments.clone(),
            gaps: self.gaps,
            sha256: format::hex(&sha),
        };
        write_manifest(&self.dir, &self, &manifest, dropped, max_arg)?;
        drop(self.lock.take());
        Ok(manifest)
    }

    fn ensure_file(&mut self) -> io::Result<()> {
        if self.file.is_some() {
            return Ok(());
        }
        self.seg_no = recover::next_seg(&self.dir);
        recover::note_seg(&self.dir, self.seg_no);
        let path = self.dir.join(format!("{:06}.open", self.seg_no));
        let mut file = OpenOptions::new().create(true).truncate(true).read(true).write(true).open(path)?;
        let opened_ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|duration| duration.as_millis() as u64).unwrap_or(0);
        let (clock_offset_ms, clock_rtt_ms) = super::clock::snapshot();
        self.segment_clock_offset_ms = clock_offset_ms;
        self.segment_clock_rtt_ms = clock_rtt_ms;
        format::write_header(&mut file, &Header {
            flags: FLAG_LZ4,
            seg_no: self.seg_no,
            opened_ms,
            run_id: self.run_id.clone(),
            producer_id: self.producer_id.clone(),
            role: self.role.clone(),
        })?;
        self.file = Some(file);
        self.opened = Some(Instant::now());
        self.segment_rows = 0;
        self.last_sync = Instant::now();
        Ok(())
    }

    fn flush_block(&mut self) -> io::Result<()> {
        if self.buf.is_empty() {
            return Ok(());
        }
        self.ensure_file()?;
        let payload = format::compress(&self.buf);
        let file = self.file.as_mut().unwrap();
        frame::write_block(file, &payload)?;
        self.segment_rows += self.pending_rows;
        self.rows += self.pending_rows;
        self.pending_rows = 0;
        self.buf.clear();
        self.last_block = Instant::now();
        Ok(())
    }

    fn rotate_if_needed(&mut self, now: Instant) -> io::Result<()> {
        let Some(file) = self.file.as_ref() else { return Ok(()) };
        let size = file.metadata()?.len();
        let age = self.opened.map(|opened| now.duration_since(opened)).unwrap_or_default();
        if size >= self.limits.max_bytes || age >= self.limits.max_age {
            self.rotate(now, false)?;
        }
        Ok(())
    }

    fn sync_if_needed(&mut self, now: Instant) -> io::Result<()> {
        if now.duration_since(self.last_sync) < self.limits.sync_age {
            return Ok(());
        }
        if let Some(file) = self.file.as_mut() {
            file.sync_data()?;
            self.last_sync = now;
        }
        Ok(())
    }

    fn rotate(&mut self, _now: Instant, recovered: bool) -> io::Result<()> {
        let Some(mut file) = self.file.take() else { return Ok(()) };
        file.flush()?;
        let end = file.metadata()?.len();
        file.sync_all()?;
        let mut body = vec![0_u8; end as usize];
        use std::io::{Read, Seek, SeekFrom};
        file.seek(SeekFrom::Start(0))?;
        file.read_exact(&mut body)?;
        let sha = format::sha256(&body);
        format::write_footer(&mut file, self.segment_rows, &sha, u32::from(recovered))?;
        file.sync_all()?;
        drop(file);
        let open = self.dir.join(format!("{:06}.open", self.seg_no));
        let sealed = self.dir.join(format!("{:06}.seg", self.seg_no));
        fs::rename(&open, &sealed)?;
        recover::fsync_dir(&self.dir)?;
        let bytes = fs::metadata(&sealed)?.len();
        self.bytes += bytes;
        self.segments.push(SegmentRecord {
            name: sealed.file_name().unwrap().to_string_lossy().into_owned(),
            rows: self.segment_rows,
            bytes,
            sha256: format::hex(&sha),
            recovered,
            clock_offset_ms: self.segment_clock_offset_ms,
            clock_rtt_ms: self.segment_clock_rtt_ms,
        });
        self.opened = None;
        self.segment_rows = 0;
        super::uploader::note_spooled();
        Ok(())
    }
}

fn write_manifest(dir: &Path, session: &Session, manifest: &Manifest, dropped: u64, max_arg: u64) -> io::Result<()> {
    let segments = manifest.segments.iter().map(|segment| {
        serde_json::json!({
            "name": segment.name,
            "rows": segment.rows,
            "bytes": segment.bytes,
            "sha256": segment.sha256,
            "recovered": segment.recovered,
            "clockOffsetMs": segment.clock_offset_ms,
            "clockRttMs": segment.clock_rtt_ms,
        })
    }).collect::<Vec<_>>();
    let body = serde_json::json!({
        "runId": session.run_id,
        "producerId": session.producer_id,
        "role": session.role,
        "final": true,
        "compression": format::COMPRESSION,
        "segments": segments,
        "rows": manifest.rows,
        "bytes": manifest.bytes,
        "dropped": dropped,
        "gaps": manifest.gaps,
        "maxArgumentBytes": max_arg,
        "sha256": manifest.sha256,
        "pendingUpload": manifest.segments.len(),
    });
    let path = dir.join("manifest.json");
    fs::write(&path, serde_json::to_vec_pretty(&body).map_err(|error| io::Error::other(error))?)?;
    OpenOptions::new().write(true).open(&path)?.sync_all()?;
    super::uploader::note_spooled();
    recover::fsync_dir(dir)
}

