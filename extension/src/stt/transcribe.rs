use std::path::PathBuf;
use std::sync::OnceLock;

use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use super::dsp;
use super::frame::StartInfo;

const MODEL_FILE: &str = "ggml-base.en.bin";

pub fn model_path() -> Option<PathBuf> {
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::System::LibraryLoader::{
        GetModuleFileNameW, GetModuleHandleExW, GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS,
        GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
    };

    let anchor = model_path as *const () as *const u16;
    let mut module = HMODULE::default();
    let ok = unsafe {
        GetModuleHandleExW(
            GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
            windows::core::PCWSTR(anchor),
            &mut module,
        )
    };
    if ok.is_err() {
        log::error!("stt: GetModuleHandleExW failed");
        return None;
    }

    let mut buf = [0u16; 1024];
    let len = unsafe { GetModuleFileNameW(module, &mut buf) } as usize;
    if len == 0 || len >= buf.len() {
        log::error!("stt: GetModuleFileNameW failed/truncated");
        return None;
    }
    let dll_path = PathBuf::from(String::from_utf16_lossy(&buf[..len]));
    let dir = dll_path.parent()?;
    Some(dir.join(MODEL_FILE))
}

fn n_threads() -> i32 {
    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    cores.clamp(1, 4) as i32
}

pub struct Transcriber {
    ctx: WhisperContext,
}

impl Transcriber {
    fn load() -> Option<Self> {
        let path = model_path()?;
        if !path.exists() {
            log::error!("stt: model not found at {}", path.display());
            return None;
        }
        match WhisperContext::new_with_params(&path, WhisperContextParameters::default()) {
            Ok(ctx) => {
                log::info!("stt: model loaded from {}", path.display());
                Some(Self { ctx })
            }
            Err(e) => {
                log::error!("stt: failed to load model: {e}");
                None
            }
        }
    }

    fn transcribe(&self, audio_f32_16k_mono: &[f32]) -> Option<String> {
        let mut state = self
            .ctx
            .create_state()
            .map_err(|e| log::error!("stt: create_state: {e}"))
            .ok()?;
        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        params.set_language(Some("en"));
        params.set_n_threads(n_threads());
        params.set_print_special(false);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);
        let hint = super::hint();
        if !hint.is_empty() {
            params.set_initial_prompt(&hint);
        }

        if let Err(e) = state.full(params, audio_f32_16k_mono) {
            log::error!("stt: whisper full() failed: {e}");
            return None;
        }
        let n = state.full_n_segments();
        let mut out = String::new();
        for i in 0..n {
            if let Some(seg) = state.get_segment(i) {
                if let Ok(text) = seg.to_str_lossy() {
                    out.push_str(&text);
                }
            }
        }
        Some(out.trim().to_string())
    }
}

static TRANSCRIBER: OnceLock<Option<Transcriber>> = OnceLock::new();

fn transcriber() -> Option<&'static Transcriber> {
    TRANSCRIBER.get_or_init(Transcriber::load).as_ref()
}

const MIN_SAMPLES_16K: usize = 16000 * 300 / 1000;

pub fn transcribe_utterance(start: &StartInfo, raw_interleaved: &[i16]) -> Option<String> {
    let mono = dsp::downmix_to_mono(raw_interleaved, start.channels);
    if start.sample_rate != 48000 {
        log::warn!("stt: unexpected sample rate {}, skipping", start.sample_rate);
        return None;
    }
    let down = dsp::decimate_48k_to_16k(&mono);
    if down.len() < MIN_SAMPLES_16K {
        return None;
    }
    let audio = dsp::i16_to_f32(&down);
    let text = transcriber()?.transcribe(&audio)?;
    if text.is_empty() { None } else { Some(text) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_utterance_is_skipped_without_model() {
        let start = StartInfo { sample_rate: 48000, channels: 1, utt_id: 1 };
        let raw = vec![0i16; 4800];
        assert_eq!(transcribe_utterance(&start, &raw), None);
    }

    #[test]
    fn unexpected_sample_rate_is_skipped() {
        let start = StartInfo { sample_rate: 44100, channels: 1, utt_id: 1 };
        let raw = vec![0i16; 48000];
        assert_eq!(transcribe_utterance(&start, &raw), None);
    }
}
