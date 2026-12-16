use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

use super::super::clock;
use super::super::uploader::{Tick, Uploader};
use super::{lock, publish, Config, CONFIG, STARTED};

const CLOCK_SAMPLES: u32 = 3;
const CLOCK_EVERY: Duration = Duration::from_secs(600);
const RETAIN_EVERY: Duration = Duration::from_secs(60);

static RETAIN_TURN: Mutex<u64> = Mutex::new(0);
static RETAIN_WAKE: Condvar = Condvar::new();

pub(super) fn start_thread() {
    if STARTED.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return;
    }
    if std::thread::Builder::new().name("uksf-telemetry-upload".to_string()).spawn(run).is_err() {
        STARTED.store(false, Ordering::Release);
        log::error!("telemetry upload thread failed to start");
        return;
    }
    if std::thread::Builder::new().name("uksf-telemetry-retain".to_string()).spawn(retain_loop).is_err() {
        log::error!("telemetry retention thread failed to start");
    }
    if std::thread::Builder::new().name("uksf-telemetry-clock".to_string()).spawn(clock_loop).is_err() {
        log::error!("telemetry clock thread failed to start");
    }
}

fn retain_loop() {
    loop {
        let seen = *lock(&RETAIN_TURN);
        let config = lock(&CONFIG).clone();
        if config.role == "client" && !config.root.as_os_str().is_empty() {
            super::super::retain::sweep(&config.root);
        }
        let turn = lock(&RETAIN_TURN);
        let _ = RETAIN_WAKE.wait_timeout_while(turn, RETAIN_EVERY, |turn| *turn == seen);
    }
}

#[cfg(test)]
pub fn nudge_retention() {
    *lock(&RETAIN_TURN) += 1;
    RETAIN_WAKE.notify_all();
}

fn run() {
    run_with(|| lock(&CONFIG).clone(), || true);
}

pub(super) fn run_with(config: impl Fn() -> Config, running: impl Fn() -> bool) {
    let mut uploader = Uploader::new(PathBuf::new()).gated();
    let mut pace = super::super::upload_pace::Pace::new(Instant::now());
    while running() {
        uploader.config = config();
        let now = Instant::now();
        let generation = super::super::wake::generation();
        let Some(tick) = super::super::upload_pace::service(&mut uploader, &mut pace, now, generation) else {
            park(&pace);
            continue;
        };
        if super::super::wake::generation() != generation {
            pace.missed(now);
        }
        publish(&uploader);
        if let Tick::Waiting(_) = tick {
            park(&pace);
        }
    }
}

fn park(pace: &super::super::upload_pace::Pace) {
    let wait = pace.deadline(Instant::now()).saturating_duration_since(Instant::now());
    if !wait.is_zero() {
        let _ = super::super::wake::wait(pace.seen(), wait);
    }
}

fn clock_loop() {
    clock_with(|| lock(&CONFIG).base_url.clone(), || true);
}

pub(super) fn clock_with(base: impl Fn() -> String, running: impl Fn() -> bool) {
    let mut best: Option<(i64, u32)> = None;
    let mut taken = 0;
    while running() {
        let base = base();
        let pause = if base.is_empty() {
            Duration::from_secs(5)
        } else {
            match sample_clock(&base) {
                Ok(sample) => {
                    best = Some(clock::prefer(best, sample));
                    taken += 1;
                    if taken < CLOCK_SAMPLES {
                        Duration::from_millis(20)
                    } else {
                        if let Some((offset, rtt)) = best.take() {
                            clock::store(offset, rtt);
                        }
                        taken = 0;
                        CLOCK_EVERY
                    }
                }
                Err(error) => {
                    log::warn!("telemetry clock sample failed: {error}");
                    Duration::from_secs(5)
                }
            }
        };
        std::thread::sleep(pause);
    }
}

fn sample_clock(base: &str) -> Result<(i64, u32), String> {
    let before = clock::utc_now_ms();
    let url = format!("{}/telemetry/time", base.trim_end_matches('/'));
    let response = ureq::get(&url).timeout(Duration::from_secs(5)).call().map_err(|error| error.to_string())?;
    let body = response.into_string().map_err(|error| error.to_string())?;
    let after = clock::utc_now_ms();
    let server = clock::parse_utc_ms(&body).ok_or_else(|| "bad time body".to_string())?;
    Ok(clock::measure(before, after, server))
}
