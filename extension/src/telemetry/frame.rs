use std::io::{self, Read, Seek, SeekFrom, Write};

const MAX_BLOCK: usize = 4 * 1024 * 1024;

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0_u32;
    for byte in bytes {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            crc = (crc >> 1) ^ (0xedb88320 & 0_u32.wrapping_sub(crc & 1));
        }
    }
    !crc
}

pub fn write_block(writer: &mut impl Write, bytes: &[u8]) -> io::Result<()> {
    if bytes.len() > MAX_BLOCK {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "block too large"));
    }
    writer.write_all(&(bytes.len() as u32).to_le_bytes())?;
    writer.write_all(&crc32(bytes).to_le_bytes())?;
    writer.write_all(bytes)
}

pub fn valid_end(reader: &mut (impl Read + Seek)) -> io::Result<u64> {
    let mut end = reader.stream_position()?;
    loop {
        let mut header = [0_u8; 8];
        match reader.read_exact(&mut header) {
            Ok(()) => (),
            Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(error) => return Err(error),
        }
        let len = u32::from_le_bytes(header[..4].try_into().unwrap()) as usize;
        let expected = u32::from_le_bytes(header[4..].try_into().unwrap());
        if len > MAX_BLOCK {
            break;
        }
        let mut bytes = vec![0; len];
        match reader.read_exact(&mut bytes) {
            Ok(()) => (),
            Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(error) => return Err(error),
        }
        if crc32(&bytes) != expected {
            break;
        }
        end = reader.stream_position()?;
    }
    reader.seek(SeekFrom::Start(end))?;
    Ok(end)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn block_has_little_endian_length_and_standard_crc() {
        let mut bytes = Vec::new();
        write_block(&mut bytes, b"123456789").unwrap();
        assert_eq!(bytes, b"\x09\0\0\0\x26\x39\xf4\xcb123456789");
        assert_eq!(valid_end(&mut Cursor::new(bytes)).unwrap(), 17);
    }

    #[test]
    fn truncated_or_corrupt_tail_is_excluded() {
        let mut bytes = Vec::new();
        write_block(&mut bytes, b"first").unwrap();
        let first_end = bytes.len() as u64;
        write_block(&mut bytes, b"second").unwrap();
        let mut truncated = Cursor::new(bytes[..bytes.len() - 1].to_vec());
        assert_eq!(valid_end(&mut truncated).unwrap(), first_end);
        assert_eq!(truncated.position(), first_end);
        *bytes.last_mut().unwrap() ^= 1;
        assert_eq!(valid_end(&mut Cursor::new(bytes)).unwrap(), first_end);
    }

    #[test]
    fn rejects_excessive_block_lengths() {
        let mut bytes = Vec::new();
        assert_eq!(write_block(&mut bytes, &vec![0; MAX_BLOCK + 1]).unwrap_err().kind(), io::ErrorKind::InvalidInput);
        assert_eq!(valid_end(&mut Cursor::new(vec![0xff; 8])).unwrap(), 0);
    }
}
