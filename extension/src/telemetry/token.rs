use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use super::producer_id::ProducerId;
use crate::raw::Raw;

struct Issued {
    token: String,
    upload_url: String,
}

enum Outcome {
    Pending,
    Ready(Result<Issued, String>),
}

struct Slot {
    generation: u64,
    outcome: Outcome,
}

static SLOTS: LazyLock<Mutex<HashMap<i32, Slot>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

pub fn telemetry_issue_token(run_id: Raw, producer_id: ProducerId) -> String {
    issue(crate::config::api_base_url(), &run_id.0, producer_id.0)
}

pub fn telemetry_token_result(producer_id: ProducerId) -> String {
    result(producer_id.0)
}

pub fn issue(base: &str, run_id: &str, producer_id: i32) -> String {
    let run_id = clean_id(run_id);
    if !valid_run(&run_id) {
        return "error: invalid id".to_string();
    }
    let generation = {
        let mut slots = lock();
        let slot = slots.entry(producer_id).or_insert(Slot { generation: 0, outcome: Outcome::Pending });
        slot.generation = slot.generation.saturating_add(1);
        slot.outcome = Outcome::Pending;
        slot.generation
    };
    let base = base.trim_end_matches('/').to_string();
    let spawned = std::thread::Builder::new().name(format!("uksf-telemetry-token-{producer_id}")).spawn(move || {
        let outcome = request_token(&base, &run_id, producer_id);
        let mut slots = lock();
        if let Some(slot) = slots.get_mut(&producer_id) {
            if slot.generation == generation {
                slot.outcome = Outcome::Ready(outcome);
            }
        }
    });
    if spawned.is_err() {
        let mut slots = lock();
        if let Some(slot) = slots.get_mut(&producer_id) {
            if slot.generation == generation {
                slot.outcome = Outcome::Ready(Err("thread".to_string()));
            }
        }
        return "error: thread".to_string();
    }
    "pending".to_string()
}

pub fn result(producer_id: i32) -> String {
    let slots = lock();
    match slots.get(&producer_id) {
        None => "error: unknown".to_string(),
        Some(slot) => match &slot.outcome {
            Outcome::Pending => "pending".to_string(),
            Outcome::Ready(Ok(issued)) => format!(r#"["{}","{}"]"#, issued.token, issued.upload_url),
            Outcome::Ready(Err(error)) => format!("error:{error}"),
        },
    }
}

fn request_token(base: &str, run_id: &str, producer_id: i32) -> Result<Issued, String> {
    let url = format!("{base}/telemetry/runs/{run_id}/producers");
    let body = format!(r#"{{"producerId":{producer_id}}}"#);
    let response = ureq::post(&url)
        .timeout(Duration::from_secs(5))
        .set("Content-Type", "application/json")
        .send_string(&body);
    match response {
        Ok(response) => token_from_body(&response.into_string().unwrap_or_default()),
        Err(ureq::Error::Status(code, response)) => Err(squash(&format!("http {code} {}", response.into_string().unwrap_or_default()))),
        Err(error) => Err(squash(&error.to_string())),
    }
}

fn token_from_body(body: &str) -> Result<Issued, String> {
    let value: serde_json::Value = serde_json::from_str(body).map_err(|error| squash(&error.to_string()))?;
    let token = sqf_safe(value.get("token").and_then(|item| item.as_str()).unwrap_or(""));
    if token.is_empty() {
        return Err("missing token".to_string());
    }
    let upload_url = value.get("uploadUrl").and_then(|item| item.as_str()).and_then(super::credential::issuer).ok_or_else(|| "invalid upload url".to_string())?;
    Ok(Issued { token, upload_url })
}

fn sqf_safe(value: &str) -> String {
    squash(value).chars().filter(|ch| *ch != '"' && !ch.is_whitespace()).collect()
}

fn clean_id(value: &str) -> String {
    let trimmed = value.trim();
    trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed).to_string()
}

fn valid_run(value: &str) -> bool {
    !value.is_empty() && value.len() <= 128 && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
}

fn squash(value: &str) -> String {
    let flat: String = value.chars().map(|ch| if ch.is_control() { ' ' } else { ch }).collect();
    flat.trim().chars().take(180).collect()
}

fn lock() -> std::sync::MutexGuard<'static, HashMap<i32, Slot>> {
    SLOTS.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::{self, Receiver};
    use std::time::{Duration, Instant};

    use super::{issue, result};

    struct Hit {
        url: String,
        body: String,
        content_type: String,
    }

    fn mock(status: u16, body: &str, delay: Duration) -> (u16, Receiver<Hit>, std::thread::JoinHandle<()>) {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let port = server.server_addr().to_ip().unwrap().port();
        let (tx, rx) = mpsc::sync_channel(1);
        let payload = body.to_string();
        let handle = std::thread::spawn(move || {
            let mut request = server.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
            let mut incoming = Vec::new();
            request.as_reader().read_to_end(&mut incoming).unwrap();
            let _ = tx.send(Hit {
                url: request.url().to_string(),
                body: String::from_utf8_lossy(&incoming).to_string(),
                content_type: request
                    .headers()
                    .iter()
                    .find(|item| item.field.equiv("Content-Type"))
                    .map(|item| item.value.as_str().to_string())
                    .unwrap_or_default(),
            });
            std::thread::sleep(delay);
            let response = tiny_http::Response::from_string(payload).with_status_code(status);
            request.respond(response).unwrap();
        });
        (port, rx, handle)
    }

    fn wait_result(producer_id: i32) -> String {
        let deadline = Instant::now() + Duration::from_secs(3);
        let mut seen = result(producer_id);
        while Instant::now() < deadline && seen == "pending" {
            std::thread::sleep(Duration::from_millis(15));
            seen = result(producer_id);
        }
        seen
    }

    #[test]
    fn result_is_pending_until_the_api_answers() {
        let (port, _hits, handle) = mock(200, r#"{"token":"later","uploadUrl":"https://api.example"}"#, Duration::from_millis(400));
        assert_eq!(issue(&format!("http://127.0.0.1:{port}"), "run-pending", 101), "pending");
        assert_eq!(result(101), "pending");
        assert_eq!(wait_result(101), r#"["later","https://api.example"]"#);
        handle.join().unwrap();
    }

    #[test]
    fn issue_posts_the_producer_and_returns_the_token() {
        let (port, hits, handle) = mock(200, r#"{"token":"abc","uploadUrl":"https://api-dev.example"}"#, Duration::ZERO);
        assert_eq!(issue(&format!("http://127.0.0.1:{port}"), "run-ok", 103), "pending");
        let hit = hits.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(hit.url, "/telemetry/runs/run-ok/producers");
        assert_eq!(hit.body, r#"{"producerId":103}"#);
        assert!(hit.content_type.contains("application/json"), "{}", hit.content_type);
        assert_eq!(wait_result(103), r#"["abc","https://api-dev.example"]"#);
        handle.join().unwrap();
    }

    #[test]
    fn issue_refuses_a_missing_or_invalid_upload_url() {
        let bodies = [
            r#"{"token":"t"}"#,
            r#"{"token":"t","uploadUrl":"file:///etc"}"#,
            r#"{"token":"t","uploadUrl":"http://"}"#,
            r#"{"token":"t","uploadUrl":"http://api.example:99999"}"#,
            r#"{"token":"t","uploadUrl":"https://api.example/?run=1"}"#,
            r#"{"token":"t","uploadUrl":"https://api.example/#top"}"#,
        ];
        for (index, body) in bodies.into_iter().enumerate() {
            let producer = 110 + index as i32;
            let (port, _hits, handle) = mock(200, body, Duration::ZERO);
            assert_eq!(issue(&format!("http://127.0.0.1:{port}"), "run-url", producer), "pending");
            assert_eq!(wait_result(producer), "error:invalid upload url", "{body}");
            handle.join().unwrap();
        }
    }

    #[test]
    fn issue_records_an_api_error() {
        let (port, _hits, handle) = mock(500, "no", Duration::ZERO);
        assert_eq!(issue(&format!("http://127.0.0.1:{port}"), "run-err", 104), "pending");
        let seen = wait_result(104);
        assert!(seen.starts_with("error:"), "{seen}");
        assert!(seen.contains("500"), "{seen}");
        handle.join().unwrap();
    }

    #[test]
    fn issue_does_not_block_on_the_api() {
        let (port, _hits, handle) = mock(200, r#"{"token":"late","uploadUrl":"https://api.example"}"#, Duration::from_millis(800));
        let started = Instant::now();
        let status = issue(&format!("http://127.0.0.1:{port}"), "run-block", 102);
        let elapsed = started.elapsed();
        assert_eq!(status, "pending");
        assert!(elapsed < Duration::from_millis(250), "{elapsed:?}");
        assert_eq!(result(102), "pending");
        assert_eq!(wait_result(102), r#"["late","https://api.example"]"#);
        handle.join().unwrap();
    }
}
