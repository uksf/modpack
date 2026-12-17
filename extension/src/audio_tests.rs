use std::path::Path;

use base64::{engine::general_purpose::STANDARD, Engine};

use super::clip::{decode_wav, filter_chunk, offset_to_cursor, ClipAccumulator};
use super::openal_target;
use crate::audio_dsp::{cutoff_from_vol, LowPass4};

fn make_wav(samples: &[i16], freq: u32) -> Vec<u8> {
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: freq,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut buf = std::io::Cursor::new(Vec::new());
    {
        let mut writer = hound::WavWriter::new(&mut buf, spec).unwrap();
        for &s in samples {
            writer.write_sample(s).unwrap();
        }
        writer.finalize().unwrap();
    }
    buf.into_inner()
}

#[test]
fn openal_is_extracted_to_the_bare_working_directory_path_the_loader_searches() {
    assert_eq!(openal_target(), Path::new("OpenAL32.dll"));
    assert!(openal_target().is_relative());
    assert_eq!(openal_target().components().count(), 1);
}

#[test]
fn decode_wav_returns_samples_and_freq() {
    let wav = make_wav(&[0, 100, -100, 32767, -32768], 24000);
    let decoded = decode_wav(&wav).unwrap();
    assert_eq!(decoded.freq, 24000);
    assert_eq!(decoded.samples, vec![0, 100, -100, 32767, -32768]);
}

#[test]
fn decode_wav_rejects_garbage() {
    assert!(decode_wav(b"not a wav").is_err());
}

#[test]
fn accumulator_concats_and_decodes_base64() {
    let original = b"hello world bytes";
    let b64 = STANDARD.encode(original);
    let (a, b) = b64.split_at(5);

    let mut acc = ClipAccumulator::new();
    acc.push(a);
    acc.push(b);
    let bytes = acc.decode().unwrap();
    assert_eq!(bytes, original);
}

#[test]
fn accumulator_rejects_bad_base64() {
    let mut acc = ClipAccumulator::new();
    acc.push("!!!not base64!!!");
    assert!(acc.decode().is_err());
}

#[test]
fn offset_to_cursor_clamps_and_scales() {
    assert_eq!(offset_to_cursor(0.0, 24000, 48000), 0);
    assert_eq!(offset_to_cursor(1000.0, 24000, 48000), 24000);
    assert_eq!(offset_to_cursor(5000.0, 24000, 48000), 48000);
    assert_eq!(offset_to_cursor(-50.0, 24000, 48000), 0);
}

#[test]
fn filter_chunk_stays_in_range_and_quiets_when_muffled() {
    let pcm: Vec<i16> = (0..4800).map(|i| if i % 2 == 0 { 16000 } else { -16000 }).collect();
    let mut f = LowPass4::new(24000.0);
    f.set_cutoff(cutoff_from_vol(0.2, 24000));
    let out = filter_chunk(&pcm, &mut f);
    assert_eq!(out.len(), pcm.len());
    assert!(out.iter().all(|&s| s.abs() <= i16::MAX));
    let tail_peak = out[2400..].iter().map(|&s| s.unsigned_abs()).max().unwrap();
    assert!(tail_peak < 4000, "muffled Nyquist should be quiet, got {tail_peak}");
}
