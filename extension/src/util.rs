use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use sha2::{Digest, Sha256};

pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn next_backoff(current: Duration) -> Duration {
    [2, 5, 10, 30, 60]
        .into_iter()
        .map(Duration::from_secs)
        .find(|step| current < *step)
        .unwrap_or(Duration::from_secs(60))
}

pub fn sha256(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}

pub fn hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 15) as usize] as char);
    }
    out
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(&sha256(bytes))
}

pub fn sqf_escape(text: &str) -> String {
    text.replace('"', "\"\"")
}

pub fn sqf_quote(text: &str) -> String {
    format!("\"{}\"", sqf_escape(text))
}

pub fn sqf_unquote(raw: &str) -> &str {
    let trimmed = raw.trim();
    trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed)
}

pub fn exe_dir() -> PathBuf {
    std::env::current_exe().ok().and_then(|path| path.parent().map(PathBuf::from)).unwrap_or_default()
}
