use std::io::Write;

use sha2::{Digest, Sha256};

use crate::telemetry::frames::Stamp;
use crate::telemetry::row::{write_sanitized, Sample};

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

pub fn encode_batch(out: &mut Vec<u8>, stamp: &Stamp, rows: &[Sample]) {
    let _ = match stamp {
        Stamp::Dated(parts) => writeln!(out, "S\t{}\t{}\t{}\t{}\t{}", parts[0], parts[1], parts[2], parts[3], parts[4]),
        Stamp::TimeOfDay(parts) => writeln!(out, "S\t{}\t{}\t{}\t{}", parts[0], parts[1], parts[2], parts[3]),
        Stamp::Raw(parts) => writeln!(out, "S\t{}\t{}\t{}\t{}", parts[0], parts[1], parts[2], parts[3]),
    };
    for row in rows {
        out.extend_from_slice(b"R\t");
        write_sanitized(out, &row.kind);
        for token in &row.fields {
            out.push(b'\t');
            token.write_to(out);
        }
        out.push(b'\n');
    }
}
