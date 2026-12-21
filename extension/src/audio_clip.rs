use std::io::Cursor;

use base64::{engine::general_purpose::STANDARD, Engine};

use crate::audio_dsp::LowPass4;

pub struct DecodedClip {
    pub samples: Vec<i16>,
    pub freq: u32,
}

pub fn decode_wav(bytes: &[u8]) -> Result<DecodedClip, String> {
    let mut reader = hound::WavReader::new(Cursor::new(bytes))
        .map_err(|e| format!("wav header: {e}"))?;
    let spec = reader.spec();
    if spec.bits_per_sample != 16 || spec.sample_format != hound::SampleFormat::Int {
        return Err(format!(
            "unsupported wav format: {} bit {:?}",
            spec.bits_per_sample, spec.sample_format
        ));
    }
    let raw: Vec<i16> = reader
        .samples::<i16>()
        .collect::<Result<_, _>>()
        .map_err(|e| format!("wav samples: {e}"))?;

    let channels = spec.channels.max(1) as usize;
    let samples = if channels == 1 {
        raw
    } else {
        raw.chunks(channels)
            .map(|frame| {
                let sum: i32 = frame.iter().map(|&s| s as i32).sum();
                (sum / channels as i32) as i16
            })
            .collect()
    };

    Ok(DecodedClip { samples, freq: spec.sample_rate })
}

pub struct ClipAccumulator {
    b64: String,
}

impl ClipAccumulator {
    pub fn new() -> Self {
        Self { b64: String::new() }
    }

    pub fn push(&mut self, chunk: &str) {
        self.b64.push_str(chunk);
    }

    pub fn decode(&self) -> Result<Vec<u8>, String> {
        STANDARD
            .decode(self.b64.as_bytes())
            .map_err(|e| format!("base64: {e}"))
    }
}

pub(super) fn offset_to_cursor(offset_ms: f32, freq: u32, len: usize) -> usize {
    ((offset_ms.max(0.0) / 1000.0 * freq as f32) as usize).min(len)
}

pub(super) fn filter_sample(sample: i16, filter: &mut LowPass4) -> i16 {
    let y = filter.process(sample as f32 / 32768.0).clamp(-1.0, 1.0);
    (y * 32767.0) as i16
}

#[cfg(test)]
pub(super) fn filter_chunk(samples: &[i16], filter: &mut LowPass4) -> Vec<i16> {
    samples.iter().map(|&s| filter_sample(s, filter)).collect()
}

pub(crate) fn stream_ready(open: bool, received: usize, prebuffer: usize, queued: usize) -> bool {
    if open { received >= prebuffer } else { queued > 0 }
}
