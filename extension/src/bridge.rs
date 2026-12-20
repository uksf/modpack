use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread::{self, JoinHandle};

use arma_rs::Context;
use crossbeam_channel::Sender;

use crate::config;
use crate::listener;
use crate::sender;

static RUNNING: AtomicBool = AtomicBool::new(false);
static CALLBACK_TX: Mutex<Option<Sender<CallbackRequest>>> = Mutex::new(None);
static BRIDGE_HANDLE: Mutex<Option<JoinHandle<()>>> = Mutex::new(None);

struct CallbackRequest {
    function: String,
    data: String,
}

pub fn fire_callback(function: &str, data: &str) {
    if let Ok(guard) = CALLBACK_TX.lock()
        && let Some(sender) = guard.as_ref()
    {
        let _ = sender.send(CallbackRequest {
            function: function.to_string(),
            data: data.to_string(),
        });
    }
}

pub fn handle_start(context: Context) -> String {
    log::info!("Start command received");

    if RUNNING.load(Ordering::SeqCst) {
        log::warn!("Already running, ignoring start");
        return "already running".to_string();
    }

    log::info!("Searching for -apiport in launch arguments");
    let Some(port) = config::find_api_port() else {
        log::error!("-apiport not found in launch arguments");
        return "error: -apiport not found in launch arguments".to_string();
    };
    log::info!("Found API port: {port}");

    config::store_api_port(port);

    let (tx, rx) = crossbeam_channel::unbounded();
    if let Ok(mut guard) = CALLBACK_TX.lock() {
        *guard = Some(tx);
    }

    let handle = thread::spawn(move || {
        log::info!("Callback bridge thread started");
        for request in rx {
            let _ = context.callback_data("uksf", &request.function, request.data);
        }
        log::info!("Callback bridge thread exiting");
    });

    if let Ok(mut guard) = BRIDGE_HANDLE.lock() {
        *guard = Some(handle);
    }

    log::info!("Starting listener on 127.0.0.1:{port}");
    if let Err(error) = listener::start(port) {
        log::error!("Failed to start listener: {error}");
        stop_callback_bridge();
        return format!("error: failed to start listener: {error}");
    }
    log::info!("Listener started");

    log::info!("Starting sender thread");
    sender::start();
    RUNNING.store(true, Ordering::SeqCst);

    let pid = std::process::id();
    log::info!("Extension fully started on port {port}, pid {pid}");
    format!("[{port},{pid}]")
}

pub fn handle_stop() -> String {
    log::info!("Stop command received");

    if !RUNNING.load(Ordering::SeqCst) {
        log::info!("Not running, nothing to stop");
        return "not running".to_string();
    }

    log::info!("Stopping listener");
    listener::stop();
    log::info!("Stopping sender");
    sender::stop();
    crate::status::clear();
    stop_callback_bridge();
    RUNNING.store(false, Ordering::SeqCst);

    log::info!("Extension stopped");
    "stopped".to_string()
}

pub fn handle_load(key: crate::raw::Raw) -> String {
    let key = key.0;
    if !RUNNING.load(Ordering::SeqCst) {
        log::warn!("Load requested for '{key}' but extension not running");
        return "error: not running".to_string();
    }

    log::info!("Loading persistence key: {key}");
    crate::loader::load(&key);
    "loading".to_string()
}

pub fn handle_event(body: crate::raw::Raw) -> String {
    if body.0.starts_with("\"[") {
        return "error: escaped event body".to_string();
    }
    if !RUNNING.load(Ordering::SeqCst) {
        return "error: not running".to_string();
    }

    let body = body.0;
    log::debug!("Queuing event: {body}");
    sender::queue_event(body).to_string()
}

pub fn handle_delivered(seq: crate::raw::Raw) -> String {
    let seq = seq.0;
    let Ok(seq) = seq.trim().parse::<u64>() else {
        return format!("error: invalid sequence '{seq}'");
    };
    crate::delivery::outcome(seq).map_or("unknown", |outcome| outcome.as_str()).to_string()
}

fn stop_callback_bridge() {
    if let Ok(mut guard) = CALLBACK_TX.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = BRIDGE_HANDLE.lock()
        && let Some(handle) = guard.take()
    {
        let _ = handle.join();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lock_running() -> std::sync::MutexGuard<'static, ()> {
        static LOCK: Mutex<()> = Mutex::new(());
        LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    #[test]
    fn test_event_before_start() {
        let _guard = lock_running();
        RUNNING.store(false, Ordering::SeqCst);
        let result = handle_event(crate::raw::Raw("[\"test\",[]]".to_string()));
        assert_eq!(result, "error: not running");
    }

    #[test]
    fn test_load_before_start() {
        let _guard = lock_running();
        RUNNING.store(false, Ordering::SeqCst);
        let result = handle_load(crate::raw::Raw("test_key".to_string()));
        assert_eq!(result, "error: not running");
    }

    #[test]
    fn test_stop_before_start() {
        let _guard = lock_running();
        RUNNING.store(false, Ordering::SeqCst);
        let result = handle_stop();
        assert_eq!(result, "not running");
    }

    #[test]
    fn test_delivered_reports_tracked_outcome_and_rejects_garbage() {
        let seq = crate::delivery::next_seq();
        assert_eq!(handle_delivered(crate::raw::Raw(seq.to_string())), "unknown");
        crate::delivery::set_outcome(seq, crate::delivery::Outcome::Lost);
        assert_eq!(handle_delivered(crate::raw::Raw(seq.to_string())), "lost");
        assert_eq!(handle_delivered(crate::raw::Raw("abc".to_string())), "error: invalid sequence 'abc'");
    }

    #[test]
    fn event_rejects_escaped_body_before_queueing() {
        assert_eq!(handle_event(crate::raw::Raw("\"[\"\"save\"\",[]]\"".to_string())), "error: escaped event body");
    }
}
