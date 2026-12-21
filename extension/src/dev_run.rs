use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use crate::config;

#[derive(Debug)]
enum Message {
    Log { run_id: String, line: String },
    Finish { run_id: String, payload: String },
}

struct State {
    run_id: String,
    buffer: String,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);
static CHANNEL: Mutex<Option<Sender<Message>>> = Mutex::new(None);

fn send(msg: Message) {
    let mut channel = CHANNEL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if channel.is_none() {
        let (tx, rx) = mpsc::channel::<Message>();
        *channel = Some(tx);

        thread::spawn(move || {
            for msg in rx {
                match msg {
                    Message::Log { run_id, line } => {
                        let url = format!("{}/dev-run/internal/{}/log", config::api_base_url(), run_id);
                        let body = serde_json::json!({ "line": line }).to_string();
                        let _ = ureq::post(&url)
                            .timeout(Duration::from_secs(5))
                            .set("Content-Type", "application/json")
                            .send_string(&body);
                    }
                    Message::Finish { run_id, payload } => {
                        deliver(config::api_base_url(), &run_id, &payload);
                        log::info!("dev_run: finish posted, exiting process");
                        std::process::exit(0);
                    }
                }
            }
        });
    }
    if let Some(tx) = channel.as_ref() {
        let _ = tx.send(msg);
    }
}

fn deliver(base: &str, run_id: &str, payload: &str) {
    let result_url = format!("{base}/dev-run/internal/{run_id}/result");
    let delivered = ureq::post(&result_url)
        .timeout(Duration::from_secs(30))
        .set("Content-Type", "text/plain")
        .send_string(payload);
    let finish_body = match delivered {
        Ok(_) => "{}".to_string(),
        Err(error) => {
            let reason = format!("result delivery failed: {error}");
            log::error!("dev_run: {reason}");
            serde_json::json!({ "status": "failed", "reason": reason }).to_string()
        }
    };
    let finish_url = format!("{base}/dev-run/internal/{run_id}/finish");
    if let Err(error) = ureq::post(&finish_url)
        .timeout(Duration::from_secs(5))
        .set("Content-Type", "application/json")
        .send_string(&finish_body)
    {
        log::error!("dev_run: finish for {run_id} failed: {error}");
    }
}

pub fn open(run_id: crate::raw::Raw) -> String {
    let run_id = run_id.0;
    let mut state = STATE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if state.is_some() {
        return "error: already open".to_string();
    }
    *state = Some(State {
        run_id,
        buffer: String::new(),
    });
    "ok".to_string()
}

pub fn chunk(run_id: crate::raw::Raw, chunk: crate::raw::Raw) -> String {
    let run_id = run_id.0;
    let chunk = chunk.0;
    let mut state = STATE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let Some(s) = state.as_mut() else {
        return "error: not open".to_string();
    };
    if s.run_id != run_id {
        return "error: runId mismatch".to_string();
    }
    s.buffer.push_str(&chunk);
    "ok".to_string()
}

pub fn log(run_id: crate::raw::Raw, line: crate::raw::Raw) -> String {
    let run_id = run_id.0;
    let line = line.0;
    if config::get_api_port() == 0 {
        return "error: extension not started".to_string();
    }
    send(Message::Log { run_id, line });
    "ok".to_string()
}

pub fn finish(run_id: crate::raw::Raw) -> String {
    let run_id = run_id.0;
    if config::get_api_port() == 0 {
        return "error: extension not started".to_string();
    }

    let payload = {
        let mut state = STATE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        match state.take() {
            Some(s) if s.run_id == run_id => s.buffer,
            Some(s) => {
                *state = Some(s);
                return "error: runId mismatch".to_string();
            }
            None => return "error: not open".to_string(),
        }
    };

    send(Message::Finish { run_id, payload });
    "ok".to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lock_state() -> std::sync::MutexGuard<'static, ()> {
        static LOCK: Mutex<()> = Mutex::new(());
        LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn reset_state() {
        let mut s = STATE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        *s = None;
    }

    fn raw(value: &str) -> crate::raw::Raw {
        crate::raw::Raw(value.to_string())
    }

    #[test]
    fn open_then_chunk_round_trip() {
        let _guard = lock_state();
        reset_state();
        assert_eq!(open(raw("R1")), "ok");
        assert_eq!(chunk(raw("R1"), raw("hello")), "ok");
        assert_eq!(chunk(raw("R2"), raw("x")), "error: runId mismatch");
    }

    fn listen(result_status: u16) -> (String, std::thread::JoinHandle<Vec<(String, String)>>) {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let base = format!("http://127.0.0.1:{}", server.server_addr().to_ip().unwrap().port());
        let handle = thread::spawn(move || {
            let mut seen = Vec::new();
            for status in [result_status, 204] {
                let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().expect("the extension sent no request");
                let mut body = String::new();
                request.as_reader().read_to_string(&mut body).unwrap();
                seen.push((request.url().to_string(), body));
                request.respond(tiny_http::Response::empty(status)).unwrap();
            }
            seen
        });
        (base, handle)
    }

    #[test]
    fn finish_follows_a_delivered_result() {
        let (base, server) = listen(204);
        deliver(&base, "R9", "payload");
        let seen = server.join().unwrap();
        assert_eq!(seen, [("/dev-run/internal/R9/result".to_string(), "payload".to_string()), ("/dev-run/internal/R9/finish".to_string(), "{}".to_string())]);
    }

    #[test]
    fn finish_reports_a_failed_result_delivery() {
        let (base, server) = listen(500);
        deliver(&base, "R8", "payload");
        let seen = server.join().unwrap();
        assert_eq!(seen[0], ("/dev-run/internal/R8/result".to_string(), "payload".to_string()));
        assert_eq!(seen[1].0, "/dev-run/internal/R8/finish");
        let finish: serde_json::Value = serde_json::from_str(&seen[1].1).unwrap();
        assert_eq!(finish["status"], "failed");
        assert!(finish["reason"].as_str().unwrap().contains("status code 500"), "{finish}");
    }

    #[test]
    fn double_open_rejected() {
        let _guard = lock_state();
        reset_state();
        assert_eq!(open(raw("R1")), "ok");
        assert_eq!(open(raw("R1")), "error: already open");
    }
}
