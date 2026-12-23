use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

pub(super) enum Fault {
    None,
    #[cfg(test)]
    Torn,
    #[cfg(test)]
    AfterRow,
}

pub(super) fn take_fault(dir: &Path) -> Fault {
    #[cfg(test)]
    {
        let path = dir.join("body-fault");
        if let Ok(mode) = std::fs::read_to_string(&path) {
            let _ = std::fs::remove_file(&path);
            clear_thread_torn();
            return if mode.trim() == "after-row" { Fault::AfterRow } else { Fault::Torn };
        }
        if take_thread_torn() {
            return Fault::Torn;
        }
    }
    #[cfg(not(test))]
    let _ = dir;
    Fault::None
}

#[cfg(test)]
pub(super) fn step_fault(dir: &Path, step: &str) -> io::Result<()> {
    match std::fs::read_to_string(dir.join("step-fault")) {
        Ok(faulty) if faulty == step => Err(io::Error::other(format!("injected {step} fault"))),
        _ => Ok(()),
    }
}

pub(super) fn write_body(file: &mut std::fs::File, body: &[u8], fault: Fault) -> io::Result<()> {
    match fault {
        Fault::None => file.write_all(body),
        #[cfg(test)]
        Fault::Torn => {
            let _ = file.write_all(b"torn");
            Err(io::Error::other("write"))
        }
        #[cfg(test)]
        Fault::AfterRow => {
            let _ = file.write_all(&prefix_after_first_row(body));
            Err(io::Error::other("write"))
        }
    }
}

pub(super) fn keep_complete_prefix(file: &mut std::fs::File, boundary: u64, buf: &mut Vec<u8>, pending: &mut u64, rows: &mut u64) {
    let end = file.stream_position().unwrap_or(boundary);
    let wrote = usize::try_from(end.saturating_sub(boundary)).unwrap_or(0);
    if wrote == 0 {
        let _ = file.set_len(boundary);
        let _ = file.seek(SeekFrom::Start(boundary));
        return;
    }
    let mut prefix = vec![0_u8; wrote];
    if file.seek(SeekFrom::Start(boundary)).is_err() || file.read_exact(&mut prefix).is_err() {
        let _ = file.set_len(boundary);
        let _ = file.seek(SeekFrom::Start(boundary));
        return;
    }
    let intact = buf.starts_with(&prefix);
    let keep = if intact { prefix.iter().rposition(|byte| *byte == b'\n').map_or(0, |index| index + 1) } else { 0 };
    let keep_at = boundary + keep as u64;
    let _ = file.set_len(keep_at);
    let _ = file.seek(SeekFrom::Start(keep_at));
    if keep == 0 {
        return;
    }
    let kept_rows = buf[..keep].split(|byte| *byte == b'\n').filter(|line| line.first() == Some(&b'R')).count() as u64;
    let kept_rows = kept_rows.min(*pending);
    *rows += kept_rows;
    *pending -= kept_rows;
    let stamp = buf[..keep].split_inclusive(|byte| *byte == b'\n').rev().find(|line| line.first() == Some(&b'S')).map(<[u8]>::to_vec);
    buf.drain(..keep);
    if let Some(stamp) = stamp.filter(|_| buf.first().is_some_and(|byte| *byte != b'S')) {
        buf.splice(..0, stamp);
    }
}

#[cfg(test)]
fn prefix_after_first_row(body: &[u8]) -> Vec<u8> {
    let mut start = 0;
    for (index, &byte) in body.iter().enumerate() {
        if byte != b'\n' {
            continue;
        }
        if body.get(start) == Some(&b'R') {
            let end = (index + 2).min(body.len());
            return body[..end].to_vec();
        }
        start = index + 1;
    }
    b"torn".to_vec()
}

#[cfg(test)]
thread_local! {
    static TORN: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

#[cfg(test)]
fn take_thread_torn() -> bool {
    TORN.with(|flag| flag.replace(false))
}

#[cfg(test)]
fn clear_thread_torn() {
    TORN.with(|flag| flag.set(false));
}

#[cfg(test)]
pub fn fail_next_body_write() {
    TORN.with(|flag| flag.set(true));
}

#[cfg(test)]
impl super::Session {
    pub fn fail_next_body_write(&mut self) {
        let _ = std::fs::write(self.dir.join("body-fault"), b"torn");
        clear_thread_torn();
    }
}
