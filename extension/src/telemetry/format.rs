use std::io::{self, Read, Write};

use sha2::{Digest, Sha256};

use crate::telemetry::parse::{Sample, stamp_parts};

pub const MAGIC: &[u8; 8] = b"UKSFCOL1";
pub const END_MAGIC: &[u8; 8] = b"UKSFEND1";
pub const VERSION: u16 = 1;
pub const FLAG_LZ4: u16 = 1;
pub const FOOTER_LEN: usize = 52;
pub const COMPRESSION: &str = "lz4";

pub struct Header {
    pub flags: u16,
    pub seg_no: u32,
    pub opened_ms: u64,
    pub run_id: String,
    pub producer_id: String,
    pub role: String,
}

fn write_str(writer: &mut impl Write, value: &str) -> io::Result<()> {
    let bytes = value.as_bytes();
    if bytes.len() > u16::MAX as usize {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "field too long"));
    }
    writer.write_all(&(bytes.len() as u16).to_le_bytes())?;
    writer.write_all(bytes)
}

fn read_str(reader: &mut impl Read) -> io::Result<String> {
    let mut len = [0_u8; 2];
    reader.read_exact(&mut len)?;
    let size = u16::from_le_bytes(len) as usize;
    if size > 256 {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "field too long"));
    }
    let mut bytes = vec![0_u8; size];
    reader.read_exact(&mut bytes)?;
    String::from_utf8(bytes).map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

pub fn write_header(writer: &mut impl Write, header: &Header) -> io::Result<()> {
    writer.write_all(MAGIC)?;
    writer.write_all(&VERSION.to_le_bytes())?;
    writer.write_all(&header.flags.to_le_bytes())?;
    writer.write_all(&header.seg_no.to_le_bytes())?;
    writer.write_all(&header.opened_ms.to_le_bytes())?;
    write_str(writer, &header.run_id)?;
    write_str(writer, &header.producer_id)?;
    write_str(writer, &header.role)
}

pub fn read_header(reader: &mut impl Read) -> io::Result<Header> {
    let mut magic = [0_u8; 8];
    reader.read_exact(&mut magic)?;
    if &magic != MAGIC {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "bad magic"));
    }
    let mut numbers = [0_u8; 16];
    reader.read_exact(&mut numbers)?;
    let version = u16::from_le_bytes(numbers[0..2].try_into().unwrap());
    if version != VERSION {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "bad version"));
    }
    Ok(Header {
        flags: u16::from_le_bytes(numbers[2..4].try_into().unwrap()),
        seg_no: u32::from_le_bytes(numbers[4..8].try_into().unwrap()),
        opened_ms: u64::from_le_bytes(numbers[8..16].try_into().unwrap()),
        run_id: read_str(reader)?,
        producer_id: read_str(reader)?,
        role: read_str(reader)?,
    })
}

pub fn write_footer(writer: &mut impl Write, rows: u64, sha: &[u8; 32], flags: u32) -> io::Result<()> {
    writer.write_all(END_MAGIC)?;
    writer.write_all(&rows.to_le_bytes())?;
    writer.write_all(sha)?;
    writer.write_all(&flags.to_le_bytes())
}

pub fn read_footer(bytes: &[u8]) -> io::Result<(u64, [u8; 32], u32)> {
    if bytes.len() < FOOTER_LEN || &bytes[..8] != END_MAGIC {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "bad footer"));
    }
    let rows = u64::from_le_bytes(bytes[8..16].try_into().unwrap());
    let mut sha = [0_u8; 32];
    sha.copy_from_slice(&bytes[16..48]);
    let flags = u32::from_le_bytes(bytes[48..52].try_into().unwrap());
    Ok((rows, sha, flags))
}

pub fn compress(bytes: &[u8]) -> Vec<u8> {
    lz4_flex::compress_prepend_size(bytes)
}

pub fn decompress(bytes: &[u8]) -> io::Result<Vec<u8>> {
    lz4_flex::decompress_size_prepended(bytes).map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error.to_string()))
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

fn field(value: &str) -> String {
    value.replace(['\t', '\n', '\r'], " ")
}

pub fn encode_batch(stamp: &str, rows: &[Sample]) -> Vec<u8> {
    let parts = stamp_parts(stamp);
    let mut out = format!("S\t{}\t{}\t{}\t{}\n", parts[0], parts[1], parts[2], parts[3]).into_bytes();
    for row in rows {
        let line = format!(
            "R\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\n",
            field(&row.kind),
            field(&row.id),
            field(&row.pos[0]),
            field(&row.pos[1]),
            field(&row.pos[2]),
            field(&row.dir[0]),
            field(&row.dir[1]),
            field(&row.dir[2]),
            field(&row.vel[0]),
            field(&row.vel[1]),
            field(&row.vel[2]),
            field(&row.anim),
            field(&row.stance),
            field(&row.parent),
            field(&row.flags)
        );
        out.extend_from_slice(line.as_bytes());
    }
    out
}
