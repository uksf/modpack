use std::fs;
use std::path::Path;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::super::delivery::{self, SealId};
use super::super::format;
use super::super::identity::{self, Slot};
use super::super::receipt_server::receipt;
use super::super::uploader::Uploader;
use super::Config;

const RUNTIME: u64 = u64::MAX - 50;
const CLIENT_DEADLINE: Duration = Duration::from_secs(3);

struct Listener {
    base: String,
    reached: Receiver<String>,
    release: Sender<()>,
}

fn listener(hold: fn(&str, &str, usize) -> bool, status: u16) -> Listener {
    let server = Arc::new(tiny_http::Server::http("127.0.0.1:0").unwrap());
    let base = format!("http://127.0.0.1:{}", server.server_addr().to_ip().unwrap().port());
    let (reached_tx, reached) = mpsc::channel();
    let (release, release_rx) = mpsc::channel::<()>();
    let release_rx = Arc::new(Mutex::new(release_rx));
    std::thread::spawn(move || {
        for (index, mut request) in server.incoming_requests().enumerate() {
            let (reached_tx, release_rx) = (reached_tx.clone(), Arc::clone(&release_rx));
            std::thread::spawn(move || {
                let mut body = Vec::new();
                let _ = request.as_reader().read_to_end(&mut body);
                let url = request.url().to_string();
                let method = request.method().to_string();
                let _ = reached_tx.send(format!("{method} {url}"));
                if hold(&method, &url, index) {
                    let _ = release_rx.lock().unwrap().recv_timeout(Duration::from_secs(20));
                }
                let sha = format::hex(&format::sha256(&body));
                let text = if url.ends_with("/telemetry/time") { r#"{"utcMs":1}"#.to_string() } else { receipt(&url, &sha) };
                let _ = request.respond(tiny_http::Response::from_string(text).with_status_code(if index == 0 { 200 } else { status }));
            });
        }
    });
    Listener { base, reached, release }
}

fn seal(dir: &Path, run: &str, producer: &str, bytes: &[u8]) -> String {
    fs::create_dir_all(dir).unwrap();
    fs::write(dir.join("000001.seg.gz"), bytes).unwrap();
    let sha = format::hex(&format::sha256(bytes));
    delivery::bind_runtime(RUNTIME, run, producer);
    delivery::expect(RUNTIME, SealId { run: run.into(), producer: producer.into(), seg_no: 1, sha: sha.clone() });
    format!("[\"committed\",\"{sha}\",\"{run}\",\"{producer}\",1]")
}

#[test]
fn clock_requests_that_keep_timing_out_leave_the_final_segment_its_window() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-clock");
    let api = listener(|method, _, _| method == "GET", 200);
    let place = Slot { server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() };
    let expected = seal(&identity::producer_dir(&root, &place, "drain-clock", "4"), "drain-clock", "4", b"final");
    let config = Config { root: root.to_path_buf(), base_url: api.base.clone(), role: "server".into(), server: "srv".into(), slot: "dedi".into(), launch: "launch-a".into() };
    let (done_tx, done) = mpsc::channel();
    let started = Instant::now();
    std::thread::spawn(move || {
        super::run_with(move || config.clone(), || delivery::receipt_for(RUNTIME).is_empty());
        let _ = done_tx.send(delivery::receipt_for(RUNTIME));
    });
    let outcome = done.recv_timeout(CLIENT_DEADLINE);
    let _ = api.release.send(());
    assert_eq!(outcome, Ok(expected), "the final receipt did not arrive within {CLIENT_DEADLINE:?} of {:?} while clock requests hung", started.elapsed());
    assert!(api.reached.try_iter().all(|request| request.starts_with("PUT")), "the upload loop sent a clock request");
}

#[test]
fn a_backlog_put_in_flight_leaves_the_final_segment_its_window() {
    let _runtime = super::super::runtime_lock();
    let root = crate::test_dir::TestDir::new("uksf-drain-backlog");
    let client = identity::for_role("client").unwrap();
    let (backlog_api, final_api) = (listener(|_, _, index| index == 0, 503), listener(|_, _, _| false, 200));
    let backlog = identity::producer_dir(&root, &client, "old-run", "1");
    fs::create_dir_all(&backlog).unwrap();
    fs::write(backlog.join("upload.credential"), format!("{}\nold", backlog_api.base)).unwrap();
    fs::write(backlog.join("000001.seg.gz"), b"backlog").unwrap();
    let last = identity::producer_dir(&root, &client, "drain-backlog", "2");
    fs::create_dir_all(&last).unwrap();
    fs::write(last.join("upload.credential"), format!("{}\nnew", final_api.base)).unwrap();
    delivery::bind_runtime(RUNTIME, "drain-backlog", "2");
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(&root, &client);
    uploader.configure("client", "http://127.0.0.1:9");
    let (done_tx, done) = mpsc::channel();
    let ticking = std::thread::spawn(move || {
        while delivery::receipt_for(RUNTIME).is_empty() {
            uploader.tick(Instant::now());
        }
        let _ = done_tx.send((delivery::receipt_for(RUNTIME), uploader.acknowledged()));
    });
    assert_eq!(backlog_api.reached.recv_timeout(Duration::from_secs(5)), Ok("PUT /telemetry/runs/old-run/producers/1/segments/1".to_string()));
    let expected = seal(&last, "drain-backlog", "2", b"final");
    let outcome = done.recv_timeout(CLIENT_DEADLINE);
    let _ = backlog_api.release.send(());
    ticking.join().unwrap();
    assert_eq!(outcome, Ok((expected, 1)), "the final receipt did not arrive within {CLIENT_DEADLINE:?} while a backlog PUT was held");
    assert_eq!(fs::read(backlog.join("000001.seg.gz")).ok().as_deref(), Some(b"backlog".as_slice()), "the abandoned backlog PUT was counted as delivered");
}
