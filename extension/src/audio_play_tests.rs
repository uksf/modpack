use std::sync::{Mutex, mpsc};

use alto::{Alto, Mono, Source};
use base64::{Engine, engine::general_purpose::STANDARD};

use super::super::AudioMsg;
use super::{STREAM_FREQ, drive, open_context};

static DEVICE: Mutex<()> = Mutex::new(());

fn wav_b64(samples: &[i16], freq: u32) -> String {
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: freq,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut buf = std::io::Cursor::new(Vec::new());
    {
        let mut writer = hound::WavWriter::new(&mut buf, spec).unwrap();
        for &sample in samples {
            writer.write_sample(sample).unwrap();
        }
        writer.finalize().unwrap();
    }
    STANDARD.encode(buf.into_inner())
}

fn context() -> Result<alto::Context, String> {
    let default_err = match Alto::load_default() {
        Ok(alto) => match open_context(&alto) {
            Some(ctx) => return Ok(ctx),
            None => "default device did not open".to_string(),
        },
        Err(e) => format!("Alto::load_default: {e}"),
    };
    let dll = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("OpenAL32.dll");
    let alto = Alto::load(&dll)
        .map_err(|e| format!("{default_err}; embedded OpenAL {}: {e}", dll.display()))?;
    let device = alto
        .open_loopback::<Mono<i16>>(None)
        .map_err(|e| format!("{default_err}; embedded OpenAL loopback: {e}"))?;
    device
        .new_context(STREAM_FREQ, None)
        .map_err(|e| format!("{default_err}; embedded OpenAL loopback context: {e}"))
}

fn audio_play(
    tx: &mpsc::Sender<AudioMsg>,
    id: &str,
    x: f32,
    y: f32,
    z: f32,
    vol: f32,
    offset_ms: f32,
) {
    tx.send(AudioMsg::Play {
        id: id.to_string(),
        pos: [x, y, z],
        vol,
        offset_ms,
    })
    .unwrap_or_else(|e| panic!("{id}: audioPlay: {e}"));
}

#[test]
fn start_stream_audio_play_opens_source_at_pose_before_feed() {
    let _hold = DEVICE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let ctx = context().unwrap_or_else(|e| panic!("OpenAL context: {e}"));
    let id = "stream-npc";
    let (x, y, z, vol) = (12.5_f32, -3.25, 1.5, 0.35);
    let (tx, rx) = mpsc::channel();
    audio_play(&tx, id, x, y, z, vol, 0.0);
    drop(tx);
    let playing = drive(rx, &ctx);
    let source = playing
        .get(id)
        .unwrap_or_else(|| panic!("{id}: source missing before feed"));
    assert_eq!(
        source.source.position::<[f32; 3]>(),
        [x, y, z],
        "{id}: pose before feed"
    );
    assert_eq!(source.source.gain(), vol, "{id}: gain before feed");
    assert!(
        source.samples.is_empty(),
        "{id}: feed ran before the pose check, samples={}",
        source.samples.len()
    );
    assert!(
        source.open,
        "{id}: stream source was not opened by audioPlay"
    );
}

#[test]
fn play_clip_audio_play_opens_source_at_pose_before_feed() {
    let _hold = DEVICE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let ctx = context().unwrap_or_else(|e| panic!("OpenAL context: {e}"));
    let id = "clip-npc";
    let (x, y, z, vol, offset_ms) = (4.0_f32, 8.5, -2.0, 0.7, 250.0);
    let samples: Vec<i16> = (0..12_000)
        .map(|i| if i % 2 == 0 { 1000 } else { -1000 })
        .collect();
    let (tx, rx) = mpsc::channel();
    tx.send(AudioMsg::Open { id: id.to_string() })
        .unwrap_or_else(|e| panic!("{id}: audioOpen: {e}"));
    tx.send(AudioMsg::Chunk {
        id: id.to_string(),
        b64: wav_b64(&samples, 24_000),
    })
    .unwrap_or_else(|e| panic!("{id}: audioChunk: {e}"));
    audio_play(&tx, id, x, y, z, vol, offset_ms);
    drop(tx);
    let playing = drive(rx, &ctx);
    let source = playing
        .get(id)
        .unwrap_or_else(|| panic!("{id}: source missing before feed"));
    assert_eq!(
        source.source.position::<[f32; 3]>(),
        [x, y, z],
        "{id}: pose before feed"
    );
    assert_eq!(source.source.gain(), vol, "{id}: gain before feed");
    assert_eq!(
        source.samples.len(),
        samples.len(),
        "{id}: clip samples missing before feed"
    );
    assert!(
        !source.open,
        "{id}: clip play opened a stream instead of the chunked clip"
    );
}
