use std::path::Path;
use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use std::thread;

use rust_embed::RustEmbed;

#[path = "audio_clip.rs"]
mod clip;
#[path = "audio_player.rs"]
mod player;

#[cfg(test)]
pub(crate) use clip::stream_ready;
#[cfg(test)]
pub(crate) use player::{STREAM_FREQ, STREAM_PREBUFFER_MS};

#[derive(RustEmbed)]
#[folder = "resources"]
struct Assets;

fn openal_target() -> &'static Path {
    Path::new("OpenAL32.dll")
}

fn ensure_openal_dll() {
    let target = openal_target();
    if target.exists() {
        return;
    }
    match Assets::get("OpenAL32.dll") {
        Some(dll) => {
            if std::fs::write(target, dll.data.as_ref()).is_err() {
                log::error!("audio: failed to write OpenAL32.dll");
            } else {
                log::info!("audio: extracted OpenAL32.dll");
            }
        }
        None => log::error!("audio: embedded OpenAL32.dll missing"),
    }
}

enum AudioMsg {
    Open { id: String },
    Chunk { id: String, b64: String },
    Feed { id: String, b64: String },
    Play { id: String, pos: [f32; 3], vol: f32, offset_ms: f32 },
    Pos { id: String, pos: [f32; 3], vol: f32 },
    Listener { forward: [f32; 3], up: [f32; 3] },
    End { id: String },
    Stop { id: String },
}

static CHANNEL: Mutex<Option<Sender<AudioMsg>>> = Mutex::new(None);

fn send(msg: AudioMsg) {
    let mut channel = CHANNEL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if channel.is_none() {
        let (tx, rx) = mpsc::channel::<AudioMsg>();
        *channel = Some(tx);
        thread::spawn(move || player::run_audio_thread(rx));
    }
    if let Some(tx) = channel.as_ref() {
        let _ = tx.send(msg);
    }
}

pub fn open(id: crate::raw::Raw) -> String {
    send(AudioMsg::Open { id: id.0 });
    "ok".to_string()
}

pub fn chunk(id: crate::raw::Raw, b64: crate::raw::Raw) -> String {
    send(AudioMsg::Chunk { id: id.0, b64: b64.0 });
    "ok".to_string()
}

pub fn play(id: crate::raw::Raw, x: f32, y: f32, z: f32, vol: f32, offset_ms: f32) -> String {
    send(AudioMsg::Play { id: id.0, pos: [x, y, z], vol, offset_ms });
    "ok".to_string()
}

pub fn feed(id: crate::raw::Raw, b64: crate::raw::Raw) -> String {
    send(AudioMsg::Feed { id: id.0, b64: b64.0 });
    "ok".to_string()
}

pub fn end(id: crate::raw::Raw) -> String {
    send(AudioMsg::End { id: id.0 });
    "ok".to_string()
}

pub fn pos(id: crate::raw::Raw, x: f32, y: f32, z: f32, vol: f32) -> String {
    send(AudioMsg::Pos { id: id.0, pos: [x, y, z], vol });
    "ok".to_string()
}

pub fn listener(dx: f32, dy: f32, dz: f32, ux: f32, uy: f32, uz: f32) -> String {
    send(AudioMsg::Listener { forward: [dx, dy, dz], up: [ux, uy, uz] });
    "ok".to_string()
}

pub fn stop(id: crate::raw::Raw) -> String {
    send(AudioMsg::Stop { id: id.0 });
    "ok".to_string()
}

#[cfg(test)]
#[path = "audio_tests.rs"]
mod tests;
