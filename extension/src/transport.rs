use std::time::Duration;

use crate::config;
use crate::delivery::event_type;

pub const ORDINARY_REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
pub const ACKNOWLEDGED_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const PROTOCOL_VERSION: &str = "2";

pub enum SendResult {
    Delivered,
    Rejected,
    Unconfirmed,
    Failed,
}

pub fn event_post(url: &str, protocol: &str, enqueue_at: &str, timeout: Duration) -> ureq::Request {
    ureq::post(url)
        .timeout(timeout)
        .set("Content-Type", "text/plain; charset=utf-8")
        .set("X-Api-Port", &config::get_api_port().to_string())
        .set("X-Enqueued-At", enqueue_at)
        .set("X-Uksf-Protocol", protocol)
}

pub fn try_send(url: &str, body: &str, enqueue_at: &str, timeout: Duration) -> SendResult {
    match event_post(url, PROTOCOL_VERSION, enqueue_at, timeout).send_string(body) {
        Ok(_) => SendResult::Delivered,
        Err(ureq::Error::Status(422, _)) => SendResult::Rejected,
        Err(error) => {
            log::error!("Failed to send {} (will retry): {error}", event_type(body));
            SendResult::Failed
        }
    }
}
