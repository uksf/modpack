use std::collections::HashMap;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use alto::{Alto, Context, Mono, Source, SourceState, StreamingSource};
use base64::{engine::general_purpose::STANDARD, Engine};

use super::clip::{decode_wav, filter_sample, offset_to_cursor, stream_ready, ClipAccumulator};
use super::AudioMsg;
use crate::audio_dsp::LowPass4;

struct Playing {
    source: StreamingSource,
    samples: Vec<i16>,
    cursor: usize,
    freq: i32,
    filter: LowPass4,
    smoothed_cutoff: f32,
    target_cutoff: f32,
    last_touch: Instant,
    open: bool,
    prebuffer: usize,
}

const CHUNK_SAMPLES_PER_SEC_DIV: usize = 50;
const TARGET_QUEUED: i32 = 6;
const CUTOFF_SMOOTH: f32 = 0.25;
pub(crate) const STREAM_FREQ: i32 = 24000;
pub(crate) const STREAM_PREBUFFER_MS: usize = 200;
const WATCHDOG: Duration = Duration::from_secs(30);
const NO_DOPPLER: f32 = 0.0;

fn open_context(alto: &Alto) -> Option<Context> {
    let device = alto.open(None).map_err(|e| log::error!("audio: open device: {e}")).ok()?;
    let context = device.new_context(None).map_err(|e| log::error!("audio: new context: {e}")).ok()?;
    let _ = context.set_position([0.0f32, 0.0, 0.0]);
    let _ = context.set_velocity([0.0f32, 0.0, 0.0]);
    let _ = context.set_orientation(([0.0f32, 0.0, 1.0], [0.0f32, 1.0, 0.0]));
    context.set_distance_model(alto::DistanceModel::Exponent);
    let _ = context.set_meters_per_unit(1.0);
    let _ = context.set_doppler_factor(NO_DOPPLER);
    Some(context)
}

fn audible_volume(vol: f32) -> f32 {
    if vol.is_finite() { vol.max(0.0) } else { 1.0 }
}

pub(super) fn run_audio_thread(rx: mpsc::Receiver<AudioMsg>) {
    super::ensure_openal_dll();
    let alto = match Alto::load_default() {
        Ok(a) => a,
        Err(e) => {
            log::error!("audio: Alto::load_default failed: {e}");
            for _ in rx {}
            return;
        }
    };
    let Some(context) = open_context(&alto) else {
        for _ in rx {}
        return;
    };

    drive(rx, &context);
}

fn drive(rx: mpsc::Receiver<AudioMsg>, context: &Context) -> HashMap<String, Playing> {
    let mut pending: HashMap<String, ClipAccumulator> = HashMap::new();
    let mut playing: HashMap<String, Playing> = HashMap::new();

    loop {
        match rx.recv_timeout(Duration::from_millis(20)) {
            Ok(AudioMsg::Open { id }) => {
                pending.insert(id, ClipAccumulator::new());
            }
            Ok(AudioMsg::Chunk { id, b64 }) => {
                if let Some(acc) = pending.get_mut(&id) {
                    acc.push(&b64);
                }
            }
            Ok(AudioMsg::Feed { id, b64 }) => {
                handle_feed(context, &mut playing, id, b64);
            }
            Ok(AudioMsg::Play { id, pos, vol, offset_ms }) => {
                let vol = audible_volume(vol);
                if let Some(acc) = pending.remove(&id) {
                    match start_streaming(context, &acc, pos, vol, offset_ms) {
                        Ok(p) => {
                            playing.insert(id, p);
                        }
                        Err(e) => log::error!("audio: play {id}: {e}"),
                    }
                } else if let Some(p) = playing.get_mut(&id) {
                    place(p, pos, vol);
                    if p.cursor == 0 {
                        p.cursor = offset_to_cursor(offset_ms, p.freq as u32, p.samples.len());
                    }
                } else {
                    match open_stream(context, pos, vol) {
                        Ok(p) => {
                            playing.insert(id, p);
                        }
                        Err(e) => log::error!("audio: play {id}: {e}"),
                    }
                }
            }
            Ok(AudioMsg::Pos { id, pos, vol }) => {
                if let Some(p) = playing.get_mut(&id) {
                    place(p, pos, audible_volume(vol));
                }
            }
            Ok(AudioMsg::Listener { forward, up }) => {
                let _ = context.set_orientation((forward, up));
            }
            Ok(AudioMsg::End { id }) => {
                if let Some(p) = playing.get_mut(&id) {
                    p.open = false;
                    p.last_touch = Instant::now();
                }
            }
            Ok(AudioMsg::Stop { id }) => {
                if let Some(mut p) = playing.remove(&id) {
                    p.source.stop();
                }
                pending.remove(&id);
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        let now = Instant::now();
        playing.retain(|_, p| {
            pump(context, p);
            keep_after_pump(p, now)
        });
    }
    playing
}

fn place(p: &mut Playing, pos: [f32; 3], vol: f32) {
    let _ = p.source.set_position(pos);
    let _ = p.source.set_gain(vol);
    p.target_cutoff = crate::audio_dsp::cutoff_from_vol(vol, p.freq as u32);
    p.last_touch = Instant::now();
}

fn new_streaming(context: &Context, pos: [f32; 3], vol: f32, freq: i32) -> Result<Playing, String> {
    let mut source = context
        .new_streaming_source()
        .map_err(|e| format!("new_streaming_source: {e}"))?;
    let _ = source.set_soft_spatialization(alto::SoftSourceSpatialization::Enabled);
    let _ = source.set_gain(vol.max(0.0));
    let _ = source.set_position(pos);

    let cutoff = crate::audio_dsp::cutoff_from_vol(vol, freq as u32);
    let filter = LowPass4::new(freq as f32);

    Ok(Playing {
        source,
        samples: Vec::new(),
        cursor: 0,
        freq,
        filter,
        smoothed_cutoff: cutoff,
        target_cutoff: cutoff,
        last_touch: Instant::now(),
        open: false,
        prebuffer: 0,
    })
}

fn open_stream(context: &Context, pos: [f32; 3], vol: f32) -> Result<Playing, String> {
    let mut p = new_streaming(context, pos, vol, STREAM_FREQ)?;
    p.open = true;
    p.prebuffer = STREAM_FREQ as usize * STREAM_PREBUFFER_MS / 1000;
    Ok(p)
}

fn handle_feed(context: &Context, playing: &mut HashMap<String, Playing>, id: String, b64: String) {
    let bytes = match STANDARD.decode(b64.as_bytes()) {
        Ok(b) => b,
        Err(e) => {
            log::error!("audio: feed {id} base64: {e}");
            return;
        }
    };
    if !playing.contains_key(&id) {
        match open_stream(context, [0.0; 3], 1.0) {
            Ok(p) => {
                playing.insert(id.clone(), p);
            }
            Err(e) => {
                log::error!("audio: feed {id}: {e}");
                return;
            }
        }
    }
    if let Some(p) = playing.get_mut(&id) {
        p.samples.extend(bytes.chunks_exact(2).map(|pair| i16::from_le_bytes([pair[0], pair[1]])));
        p.last_touch = Instant::now();
    }
}

fn start_streaming(
    context: &Context,
    acc: &ClipAccumulator,
    pos: [f32; 3],
    vol: f32,
    offset_ms: f32,
) -> Result<Playing, String> {
    let bytes = acc.decode()?;
    let clip = decode_wav(&bytes)?;
    let freq = clip.freq as i32;
    let cursor = offset_to_cursor(offset_ms, clip.freq, clip.samples.len());

    let mut p = new_streaming(context, pos, vol, freq)?;
    p.samples = clip.samples;
    p.cursor = cursor;
    Ok(p)
}

fn pump(context: &Context, p: &mut Playing) {
    while p.source.buffers_processed() > 0 {
        let _ = p.source.unqueue_buffer();
    }
    let chunk = (p.freq as usize / CHUNK_SAMPLES_PER_SEC_DIV).max(1);
    while p.source.buffers_queued() < TARGET_QUEUED && p.cursor < p.samples.len() {
        p.smoothed_cutoff += (p.target_cutoff - p.smoothed_cutoff) * CUTOFF_SMOOTH;
        p.filter.set_cutoff(p.smoothed_cutoff);
        let end = (p.cursor + chunk).min(p.samples.len());
        let frames: Vec<Mono<i16>> = p.samples[p.cursor..end]
            .iter()
            .map(|&s| Mono { center: filter_sample(s, &mut p.filter) })
            .collect();
        let Ok(buf) = context.new_buffer::<Mono<i16>, _>(frames, p.freq) else { break };
        if p.source.queue_buffer(buf).is_err() {
            break;
        }
        p.cursor = end;
        p.last_touch = Instant::now();
    }
    let buffered = p.source.buffers_queued() as usize * chunk;
    let ready = stream_ready(p.open, p.samples.len(), p.prebuffer, p.source.buffers_queued() as usize);
    match p.source.state() {
        SourceState::Playing if buffered == 0 && p.open => {
            let _ = p.source.pause();
        }
        SourceState::Paused | SourceState::Initial if ready => {
            let _ = p.source.play();
        }
        _ => {}
    }
}

fn keep_after_pump(p: &mut Playing, now: Instant) -> bool {
    let drained = !p.open && p.cursor >= p.samples.len() && p.source.buffers_queued() == 0;
    let expired = now.duration_since(p.last_touch) > WATCHDOG;
    if drained || expired {
        p.source.stop();
        return false;
    }
    true
}

#[cfg(test)]
#[path = "audio_play_tests.rs"]
mod play_tests;
