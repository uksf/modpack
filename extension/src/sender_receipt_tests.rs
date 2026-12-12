use std::sync::atomic::{AtomicBool, AtomicU32, Ordering as AtomicOrdering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use super::{tests::wait_for, RetryQueue};
use crate::config;
use crate::delivery::{next_seq, outcome, Outcome};

#[test]
fn bare_200_without_a_receipt_is_unconfirmed() {
    let (url, count, stop) = responding(|_, _| (200, String::new()));
    let queue = RetryQueue::saves(url, 10, Duration::from_millis(50), Duration::from_secs(120));
    queue.start();
    let seq = next_seq();
    queue.enqueue(seq, r#"["persistence_save",[["key","k"]]]"#.to_string(), "2026-10-09T18:14:21.108Z".to_string());

    assert!(wait_for(|| outcome(seq) == Some(Outcome::Unconfirmed), Duration::from_secs(3)));
    thread::sleep(Duration::from_millis(200));
    assert_eq!(count.load(AtomicOrdering::SeqCst), 1);
    assert_ne!(outcome(seq), Some(Outcome::Delivered));
    queue.stop();
    stop.store(true, AtomicOrdering::SeqCst);
}

#[test]
fn a_receipt_with_the_wrong_hash_is_unconfirmed() {
    let (url, count, stop) = responding(|request, _| {
        let save_id = header(request, "X-Save-Id");
        let body = format!(r#"{{"status":"committed","saveId":"{save_id}","sha256":"{}"}}"#, "0".repeat(64));
        (200, body)
    });
    let queue = RetryQueue::saves(url, 10, Duration::from_millis(50), Duration::from_secs(120));
    queue.start();
    let seq = next_seq();
    queue.enqueue(seq, r#"["persistence_save",[["key","k"]]]"#.to_string(), "2026-10-09T18:14:21.108Z".to_string());

    assert!(wait_for(|| outcome(seq) == Some(Outcome::Unconfirmed), Duration::from_secs(3)));
    thread::sleep(Duration::from_millis(200));
    assert_eq!(count.load(AtomicOrdering::SeqCst), 1);
    assert_ne!(outcome(seq), Some(Outcome::Delivered));
    queue.stop();
    stop.store(true, AtomicOrdering::SeqCst);
}

#[test]
fn a_matching_receipt_is_delivered() {
    let (url, _count, stop) = responding(|request, _| {
        let save_id = header(request, "X-Save-Id");
        let sha = header(request, "X-Save-Sha256");
        (200, format!(r#"{{"status":"committed","saveId":"{save_id}","sha256":"{sha}"}}"#))
    });
    let queue = RetryQueue::saves(url, 10, Duration::from_millis(50), Duration::from_secs(120));
    queue.start();
    let seq = next_seq();
    queue.enqueue(seq, r#"["persistence_save",[["key","k"]]]"#.to_string(), "2026-10-09T18:14:21.108Z".to_string());

    assert!(wait_for(|| outcome(seq) == Some(Outcome::Delivered), Duration::from_secs(3)));
    queue.stop();
    stop.store(true, AtomicOrdering::SeqCst);
}

fn header(request: &tiny_http::Request, name: &str) -> String {
    request
        .headers()
        .iter()
        .find(|header| header.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|header| header.value.as_str().to_string())
        .unwrap_or_default()
}

fn responding(reply: impl Fn(&tiny_http::Request, &str) -> (u16, String) + Send + 'static) -> (String, Arc<AtomicU32>, Arc<AtomicBool>) {
    config::store_api_port(2302);
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let count = Arc::new(AtomicU32::new(0));
    let stop = Arc::new(AtomicBool::new(false));
    let (count_clone, stop_clone) = (Arc::clone(&count), Arc::clone(&stop));
    thread::spawn(move || {
        while !stop_clone.load(AtomicOrdering::SeqCst) {
            if let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(20)) {
                let mut body = String::new();
                let _ = request.as_reader().read_to_string(&mut body);
                count_clone.fetch_add(1, AtomicOrdering::SeqCst);
                let (status, text) = reply(&request, &body);
                let response = tiny_http::Response::from_string(text).with_status_code(status);
                let _ = request.respond(response);
            }
        }
    });
    (format!("http://127.0.0.1:{port}/gameservers/events"), count, stop)
}
