use std::time::Duration;

use sha2::{Digest, Sha256};

use crate::config;
use crate::delivery::event_type;
use crate::transport::SendResult;

const PROTOCOL_VERSION: &str = "3";

pub fn identity(receipts: bool, seq: u64, body: &str) -> (String, String) {
    if !receipts {
        return (String::new(), String::new());
    }
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    (format!("{seq:016x}{nanos:032x}"), sha256_hex(body.as_bytes()))
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(64);
    for byte in Sha256::digest(bytes) {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0xf) as usize] as char);
    }
    out
}

const HEX: &[u8; 16] = b"0123456789abcdef";

pub fn try_send(url: &str, body: &str, enqueue_at: &str, save_id: &str, sha256: &str, timeout: Duration) -> SendResult {
    let api_port = config::get_api_port().to_string();
    match ureq::post(url)
        .timeout(timeout)
        .set("Content-Type", "text/plain; charset=utf-8")
        .set("X-Api-Port", &api_port)
        .set("X-Enqueued-At", enqueue_at)
        .set("X-Uksf-Protocol", PROTOCOL_VERSION)
        .set("X-Save-Id", save_id)
        .set("X-Save-Sha256", sha256)
        .send_string(body)
    {
        Ok(response) => finish(response.status(), response.into_string(), save_id, sha256, body),
        Err(ureq::Error::Status(status, response)) => finish(status, response.into_string(), save_id, sha256, body),
        Err(error) => {
            log::error!("Failed to send {} (will retry): {error}", event_type(body));
            SendResult::Failed
        }
    }
}

fn finish(status: u16, body: Result<String, std::io::Error>, save_id: &str, sha256: &str, event: &str) -> SendResult {
    match body {
        Ok(text) => classify(status, &text, save_id, sha256, event),
        Err(error) => {
            log::error!("Failed to read {} response (will retry): {error}", event_type(event));
            SendResult::Failed
        }
    }
}

fn classify(status: u16, body: &str, save_id: &str, sha256: &str, event: &str) -> SendResult {
    if status == 422 {
        return SendResult::Rejected;
    }
    if status == 200 && matching_receipt(body, save_id, sha256) {
        return SendResult::Delivered;
    }
    if (200..300).contains(&status) || status == 409 {
        log::error!("{} unconfirmed: seq body hash {sha256}, response status {status}", event_type(event));
        return SendResult::Unconfirmed;
    }
    log::error!("Failed to send {} (will retry): HTTP {status}", event_type(event));
    SendResult::Failed
}

fn matching_receipt(body: &str, save_id: &str, sha256: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else {
        return false;
    };
    let status = value.get("status").and_then(|item| item.as_str());
    let id = value.get("saveId").and_then(|item| item.as_str());
    let hash = value.get("sha256").and_then(|item| item.as_str());
    matches!(status, Some("committed" | "duplicate")) && id == Some(save_id) && hash == Some(sha256)
}
