use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use super::{enqueue_on, open_lanes};
use crate::config;
use crate::delivery::next_seq;

struct HeldSave {
    url: String,
    seen: Arc<Mutex<Vec<String>>>,
    release: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
}

#[test]
fn a_held_save_does_not_block_a_control_message() {
    let held = holding_server();
    config::store_api_port(2302);
    let lanes = open_lanes(held.url);
    enqueue_on(&lanes, next_seq(), r#"["persistence_save",[["key","k"]]]"#.to_string(), "2026-10-09T18:14:21.108Z".to_string());

    assert!(wait_for(|| held.seen.lock().unwrap().iter().any(|body| body.contains("persistence_save")), Duration::from_secs(3)));
    enqueue_on(&lanes, next_seq(), r#"["lifecycle_goal",[["goal","shutdown"]]]"#.to_string(), "2026-10-09T18:14:22.108Z".to_string());

    let control_arrived = wait_for(|| held.seen.lock().unwrap().iter().any(|body| body.contains("lifecycle_goal")), Duration::from_secs(3));
    assert!(control_arrived, "control stayed behind the held save: {:?}", held.seen.lock().unwrap());
    assert!(!held.release.load(Ordering::SeqCst), "the save request was still held");

    held.release.store(true, Ordering::SeqCst);
    lanes.saves.stop();
    lanes.acknowledged.stop();
    lanes.ordinary.stop();
    held.stop.store(true, Ordering::SeqCst);
}

fn wait_for(condition: impl Fn() -> bool, limit: Duration) -> bool {
    let deadline = Instant::now() + limit;
    while Instant::now() < deadline {
        if condition() {
            return true;
        }
        thread::sleep(Duration::from_millis(10));
    }
    condition()
}

fn holding_server() -> HeldSave {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let seen = Arc::new(Mutex::new(Vec::new()));
    let release = Arc::new(AtomicBool::new(false));
    let stop = Arc::new(AtomicBool::new(false));
    let (seen_clone, release_clone, stop_clone) = (Arc::clone(&seen), Arc::clone(&release), Arc::clone(&stop));
    thread::spawn(move || {
        while !stop_clone.load(Ordering::SeqCst) {
            if let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(20)) {
                let mut body = String::new();
                let _ = request.as_reader().read_to_string(&mut body);
                seen_clone.lock().unwrap().push(body.clone());
                if body.contains("persistence_save") {
                    let release = Arc::clone(&release_clone);
                    thread::spawn(move || {
                        while !release.load(Ordering::SeqCst) {
                            thread::sleep(Duration::from_millis(10));
                        }
                        let _ = request.respond(tiny_http::Response::empty(200));
                    });
                } else {
                    let _ = request.respond(tiny_http::Response::empty(200));
                }
            }
        }
    });
    HeldSave { url: format!("http://127.0.0.1:{port}/gameservers/events"), seen, release, stop }
}
