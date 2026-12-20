use arma_rs::{arma, Extension};
use simplelog::{LevelFilter, WriteLogger};
use std::fs::{self, File};
use std::path::PathBuf;

#[cfg(windows)]
mod audio;
#[cfg(windows)]
mod audio_dsp;
#[cfg(all(test, windows))]
mod audio_stream_tests;
mod bridge;
mod raw;
#[cfg(windows)]
mod client_commands;
mod telemetry;
#[cfg(test)]
mod test_dir;
mod config;
mod delivery;
mod file_export;
mod dev_run;
#[cfg(windows)]
mod input;
mod lanes;
mod listener;
mod loader;
#[cfg(windows)]
mod npc_voices;
mod save_send;
mod sender;
mod status;
#[cfg(windows)]
mod stt;
mod transport;
mod util;

fn logs_dir() -> PathBuf {
    util::exe_dir().join("logs")
}

fn prune_old_logs(dir: &std::path::Path, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut logs: Vec<_> = entries
        .filter_map(Result::ok)
        .filter(|e| {
            e.path()
                .file_name()
                .is_some_and(|n| n.to_string_lossy().starts_with("uksf_") && n.to_string_lossy().ends_with(".log"))
        })
        .collect();
    logs.sort_by_key(|e| std::cmp::Reverse(e.path()));
    for old in logs.into_iter().skip(keep) {
        let _ = fs::remove_file(old.path());
    }
}

fn init_logger() {
    let dir = logs_dir();
    let _ = fs::create_dir_all(&dir);
    prune_old_logs(&dir, 9);

    let timestamp = chrono::Local::now().format("%Y-%m-%d_%H-%M-%S");
    let log_path = dir.join(format!("uksf_{timestamp}.log"));
    if let Ok(file) = File::create(&log_path) {
        let _ = WriteLogger::init(LevelFilter::Info, simplelog::Config::default(), file);
    }
}

#[arma]
fn init() -> Extension {
    unsafe { arma_rs::RVExtensionFeatureFlags |= 1 << 3; }
    init_logger();

    let builder = Extension::build()
        .version(env!("CARGO_PKG_VERSION").to_string())
        .allow_no_args()
        .command("start", bridge::handle_start)
        .command("stop", bridge::handle_stop)
        .command("event", bridge::handle_event)
        .command("delivered", bridge::handle_delivered)
        .command("load", bridge::handle_load)
        .command("fileExportOpen", file_export::open)
        .command("fileExportWrite", file_export::write)
        .command("fileExportClose", file_export::close)
        .command("fileExportFinish", file_export::finish)
        .command("devRunOpen", dev_run::open)
        .command("devRunChunk", dev_run::chunk)
        .command("devRunLog", dev_run::log)
        .command("devRunFinish", dev_run::finish)
        .command("telemetryOpen", telemetry::telemetry_open)
        .command("telemetry", telemetry::telemetry)
        .command("telemetrySeal", telemetry::telemetry_seal)
        .command("telemetryStatus", telemetry::telemetry_status)
        .command("telemetryToken", telemetry::telemetry_token)
        .command("telemetryFlush", telemetry::telemetry_flush)
        .command("telemetryIssueToken", telemetry::telemetry_issue_token)
        .command("telemetryTokenResult", telemetry::telemetry_token_result)
        .command("telemetryRotate", telemetry::telemetry_rotate);
    #[cfg(windows)]
    let builder = client_commands::register(builder);
    builder.finish()
}

#[cfg(test)]
mod feature_tests {
    #[test]
    fn init_enables_raw_string_arguments() {
        let _extension = super::init();
        let flags = unsafe { arma_rs::RVExtensionFeatureFlags };
        assert_ne!(flags & (1 << 3), 0);
    }
}
