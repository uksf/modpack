use std::io::{BufRead, Read, Write};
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

pub struct DroppingServer {
    port: u16,
    connections: Arc<Mutex<usize>>,
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl DroppingServer {
    pub fn start(dropped: usize) -> Self {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let connections = Arc::new(Mutex::new(0));
        let stop = Arc::new(AtomicBool::new(false));
        let (seen, stopping) = (Arc::clone(&connections), Arc::clone(&stop));
        let handle = std::thread::spawn(move || {
            while !stopping.load(Ordering::Acquire) {
                let Ok((mut stream, _)) = listener.accept() else {
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                };
                stream.set_nonblocking(false).unwrap();
                let index = {
                    let mut seen = seen.lock().unwrap();
                    *seen += 1;
                    *seen - 1
                };
                let committed = read_and_receipt(&stream);
                if index >= dropped {
                    let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{committed}", committed.len());
                }
            }
        });
        Self { port, connections, stop, handle: Some(handle) }
    }

    pub fn base(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn connections(&self) -> usize {
        *self.connections.lock().unwrap()
    }
}

impl Drop for DroppingServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn read_and_receipt(stream: &std::net::TcpStream) -> String {
    let mut reader = std::io::BufReader::new(stream.try_clone().unwrap());
    let mut lines = Vec::new();
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
            break;
        }
        lines.push(line);
    }
    let value = |name: &str| lines.iter().find_map(|line| line.split_once(": ").filter(|(key, _)| key.eq_ignore_ascii_case(name)).map(|(_, value)| value.trim().to_string())).unwrap_or_default();
    let mut body = vec![0; value("Content-Length").parse().unwrap_or(0)];
    let _ = reader.read_exact(&mut body);
    let url = lines.first().and_then(|line| line.split(' ').nth(1)).unwrap_or("").to_string();
    receipt(&url, &value("X-Uksf-Sha256"))
}
