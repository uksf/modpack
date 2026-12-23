use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::config;
use crate::delivery::{event_type, is_acknowledged_type, is_save_type, next_seq};
use crate::sender::{RetryQueue, ACKNOWLEDGED_GIVE_UP_AFTER, MAX_QUEUE_SIZE};

pub fn extract_server_status_data(body: &str) -> Option<&str> {
    const PREFIX: &str = "[\"server_status\",";
    let inner = body.trim().strip_prefix(PREFIX)?.strip_suffix(']')?;
    Some(inner.trim())
}

struct Lanes {
    ordinary: Arc<RetryQueue>,
    acknowledged: Arc<RetryQueue>,
    saves: Arc<RetryQueue>,
}

static LANES: Mutex<Option<Lanes>> = Mutex::new(None);

pub fn start() {
    install(format!("{}/gameservers/events", config::api_base_url()));
}

fn install(url: String) {
    log::info!("Sender starting, posting to {url}");
    let lanes = open_lanes(url);
    if let Ok(mut guard) = LANES.lock() {
        *guard = Some(lanes);
    }
}

fn open_lanes(url: String) -> Lanes {
    let ordinary = RetryQueue::new(url.clone(), MAX_QUEUE_SIZE, Duration::from_secs(1));
    let acknowledged = RetryQueue::acknowledged(url.clone(), MAX_QUEUE_SIZE, Duration::from_secs(1), ACKNOWLEDGED_GIVE_UP_AFTER);
    let saves = RetryQueue::saves(url, MAX_QUEUE_SIZE, Duration::from_secs(1), ACKNOWLEDGED_GIVE_UP_AFTER);
    ordinary.start();
    acknowledged.start();
    saves.start();
    Lanes { ordinary, acknowledged, saves }
}

pub fn stop() {
    if let Ok(mut guard) = LANES.lock()
        && let Some(lanes) = guard.take()
    {
        lanes.ordinary.stop();
        lanes.acknowledged.stop();
        lanes.saves.stop();
    }
}

pub fn queue_event(body: String) -> u64 {
    if let Some(data_sqf) = extract_server_status_data(&body) {
        crate::status::cache_status(data_sqf);
    }

    let seq = next_seq();
    let enqueue_at = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string();

    if let Ok(guard) = LANES.lock()
        && let Some(lanes) = guard.as_ref()
    {
        enqueue_on(lanes, seq, body, enqueue_at);
    }
    seq
}

fn enqueue_on(lanes: &Lanes, seq: u64, body: String, enqueue_at: String) {
    let kind = event_type(&body);
    let lane = if is_save_type(kind) {
        &lanes.saves
    } else if is_acknowledged_type(kind) {
        &lanes.acknowledged
    } else {
        &lanes.ordinary
    };
    lane.enqueue(seq, body, enqueue_at);
}

#[cfg(test)]
#[path = "lanes_tests.rs"]
mod tests;
