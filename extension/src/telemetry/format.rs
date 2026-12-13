use sha2::{Digest, Sha256};

use crate::telemetry::parse::{dated_parts, stamp_parts};
use crate::telemetry::row::Sample;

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

pub fn header_line(run: &str, producer: &str, role: &str, seg: u32, opened_ms: u64, offset_ms: i64, rtt_ms: u32) -> String {
    format!("H\t{run}\t{producer}\t{role}\t{seg}\t{opened_ms}\t{offset_ms}\t{rtt_ms}\n")
}

pub fn encode_batch(stamp: &str, rows: &[Sample]) -> Vec<u8> {
    let mut out = if let Some(parts) = dated_parts(stamp) {
        format!("S\t{}\t{}\t{}\t{}\t{}\n", parts[0], parts[1], parts[2], parts[3], parts[4]).into_bytes()
    } else {
        let parts = stamp_parts(stamp);
        format!("S\t{}\t{}\t{}\t{}\n", parts[0], parts[1], parts[2], parts[3]).into_bytes()
    };
    for row in rows {
        out.extend_from_slice(b"R\t");
        out.extend_from_slice(crate::telemetry::row::sanitize(&row.kind).as_bytes());
        for token in &row.fields {
            out.push(b'\t');
            out.extend_from_slice(token.encode().as_bytes());
        }
        out.push(b'\n');
    }
    out
}
