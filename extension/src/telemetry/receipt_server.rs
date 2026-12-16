use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Hit {
    pub url: String,
    pub auth: String,
    pub sha: String,
    pub body: Vec<u8>,
}

pub struct ReceiptServer {
    pub port: u16,
    hits: Arc<Mutex<Vec<Hit>>>,
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

pub fn receipt(url: &str, sha: &str) -> String {
    let parts: Vec<&str> = url.split('/').filter(|part| !part.is_empty()).collect();
    format!(
        r#"{{"status":"committed","sha256":"{sha}","run":"{}","producer":{},"segNo":{}}}"#,
        parts.get(2).copied().unwrap_or(""),
        parts.get(4).copied().unwrap_or("0"),
        parts.get(6).copied().unwrap_or("0")
    )
}

impl ReceiptServer {
    pub fn committed() -> Self {
        Self::start(|_, hit| (200, receipt(&hit.url, &hit.sha)))
    }

    pub fn start(mut reply: impl FnMut(usize, &Hit) -> (u16, String) + Send + 'static) -> Self {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let port = server.server_addr().to_ip().unwrap().port();
        let hits = Arc::new(Mutex::new(Vec::new()));
        let stop = Arc::new(AtomicBool::new(false));
        let (record, stopping) = (Arc::clone(&hits), Arc::clone(&stop));
        let handle = std::thread::spawn(move || {
            while !stopping.load(Ordering::Acquire) {
                let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(20)) else { continue };
                if !request.url().starts_with("/telemetry/") {
                    let _ = request.respond(tiny_http::Response::empty(404));
                    continue;
                }
                let mut body = Vec::new();
                let _ = request.as_reader().read_to_end(&mut body);
                let hit = Hit { url: request.url().to_string(), auth: header(&request, "Authorization"), sha: header(&request, "X-Uksf-Sha256"), body };
                let index = {
                    let mut seen = record.lock().unwrap();
                    seen.push(hit.clone());
                    seen.len() - 1
                };
                let (status, text) = reply(index, &hit);
                let _ = request.respond(tiny_http::Response::from_string(text).with_status_code(status));
            }
        });
        Self { port, hits, stop, handle: Some(handle) }
    }

    pub fn base(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn hits(&self) -> Vec<Hit> {
        self.hits.lock().unwrap().clone()
    }

    pub fn count(&self) -> usize {
        self.hits.lock().unwrap().len()
    }
}

impl Drop for ReceiptServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn header(request: &tiny_http::Request, name: &'static str) -> String {
    request.headers().iter().find(|item| item.field.equiv(name)).map(|item| item.value.as_str().to_string()).unwrap_or_default()
}
