use arma_rs::ExtensionBuilder;

use crate::audio;
use crate::input;
use crate::npc_voices;
use crate::stt;

pub fn register(builder: ExtensionBuilder) -> ExtensionBuilder {
    builder
        .command("npcVoices", npc_voices::get)
        .command("pressSpace", input::press_space)
        .command("audioOpen", audio::open)
        .command("audioChunk", audio::chunk)
        .command("audioPlay", audio::play)
        .command("audioFeed", audio::feed)
        .command("audioEnd", audio::end)
        .command("audioPos", audio::pos)
        .command("audioListener", audio::listener)
        .command("audioStop", audio::stop)
        .command("sttStart", stt::start)
        .command("sttStop", stt::stop)
        .command("sttHint", stt::set_hint)
}
