use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use super::super::format;
use super::super::receipt_server::receipt;
use super::super::uploader::{Tick, Uploader};

pub type Reply = fn(&str, usize, &str) -> (u16, String);

pub struct PreparePause {
    pub path: PathBuf,
    pub reached: mpsc::Sender<()>,
    pub release: Receiver<()>,
}

pub static PREPARE: Mutex<Option<PreparePause>> = Mutex::new(None);

pub fn prepared(path: &Path) {
    let pause = {
        let mut slot = PREPARE.lock().unwrap();
        if slot.as_ref().is_some_and(|pause| pause.path == path) { slot.take() } else { None }
    };
    if let Some(pause) = pause {
        let _ = pause.reached.send(());
        let _ = pause.release.recv_timeout(Duration::from_secs(10));
    }
}

fn join_within(handle: JoinHandle<()>, name: &str) {
    let (sent, done) = mpsc::channel();
    std::thread::spawn(move || { let _ = sent.send(handle.join()); });
    match done.recv_timeout(Duration::from_secs(10)) {
        Ok(Ok(())) => {}
        Ok(Err(_)) => panic!("{name} worker panicked"),
        Err(error) => panic!("{name} worker did not stop: {error}"),
    }
}

pub fn committed(url: &str, _: usize, sha: &str) -> (u16, String) {
    (200, receipt(url, sha))
}

pub fn clock_time(_: &str, _: usize, _: &str) -> (u16, String) {
    (200, r#"{"utcMs":1}"#.to_string())
}

pub fn mismatched_first(url: &str, index: usize, sha: &str) -> (u16, String) {
    (200, receipt(url, if index == 0 { "0000" } else { sha }))
}

#[derive(Default)]
pub struct Gate {
    open: Mutex<bool>,
    opened: Condvar,
}

impl Gate {
    fn release(&self) {
        *self.open.lock().unwrap() = true;
        self.opened.notify_all();
    }
}

pub struct Api {
    pub base: String,
    reached: Receiver<String>,
    gate: Arc<Gate>,
    hits: Arc<Mutex<Vec<String>>>,
    answered: Arc<Mutex<usize>>,
    stop: Arc<AtomicBool>,
    accept: Option<JoinHandle<()>>,
}

impl Api {
    pub fn start(held: fn(&str) -> bool, reply: Reply) -> Self {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let base = format!("http://127.0.0.1:{}", server.server_addr().to_ip().unwrap().port());
        let (reached_tx, reached) = mpsc::channel();
        let (gate, hits, answered, stop) = (Arc::new(Gate::default()), Arc::new(Mutex::new(Vec::new())), Arc::new(Mutex::new(0)), Arc::new(AtomicBool::new(false)));
        let (gate_in, hits_in, answered_in, stop_in) = (Arc::clone(&gate), Arc::clone(&hits), Arc::clone(&answered), Arc::clone(&stop));
        let accept = std::thread::spawn(move || {
            let mut workers = Vec::new();
            while !stop_in.load(Ordering::Acquire) {
                let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(20)) else { continue };
                let (reached_tx, gate, hits, answered) = (reached_tx.clone(), Arc::clone(&gate_in), Arc::clone(&hits_in), Arc::clone(&answered_in));
                workers.push(std::thread::spawn(move || {
                    let mut body = Vec::new();
                    let _ = request.as_reader().read_to_end(&mut body);
                    let line = format!("{} {}", request.method(), request.url());
                    if !request.url().starts_with("/telemetry/") {
                        let _ = request.respond(tiny_http::Response::empty(404));
                        return;
                    }
                    let index = {
                        let mut seen = hits.lock().unwrap();
                        seen.push(line.clone());
                        seen.len() - 1
                    };
                    let _ = reached_tx.send(line.clone());
                    if held(&line) {
                        let open = gate.open.lock().unwrap();
                        drop(gate.opened.wait_timeout_while(open, Duration::from_secs(20), |open| !*open).unwrap());
                    }
                    let (status, text) = reply(request.url(), index, &format::hex(&format::sha256(&body)));
                    *answered.lock().unwrap() += 1;
                    let _ = request.respond(tiny_http::Response::from_string(text).with_status_code(status));
                }));
            }
            for worker in workers {
                join_within(worker, "HTTP request");
            }
        });
        Self { base, reached, gate, hits, answered, stop, accept: Some(accept) }
    }

    pub fn reached(&self, within: Duration) -> Result<String, mpsc::RecvTimeoutError> {
        self.reached.recv_timeout(within)
    }

    pub fn open(&self) {
        self.gate.release();
    }

    pub fn hits(&self) -> Vec<String> {
        self.hits.lock().unwrap().clone()
    }

    pub fn answered(&self) -> usize {
        *self.answered.lock().unwrap()
    }
}

impl Drop for Api {
    fn drop(&mut self) {
        self.open();
        self.stop.store(true, Ordering::Release);
        if let Some(accept) = self.accept.take() {
            join_within(accept, "HTTP listener");
        }
    }
}

pub struct Driver {
    reports: Receiver<String>,
    barrier: mpsc::Sender<mpsc::Sender<()>>,
    gates: Vec<Arc<Gate>>,
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl Driver {
    pub fn start(mut uploader: Uploader, apis: &[&Api]) -> Self {
        let (report, reports) = mpsc::channel();
        let (barrier, barriers) = mpsc::channel::<mpsc::Sender<()>>();
        let stop = Arc::new(AtomicBool::new(false));
        let stopping = Arc::clone(&stop);
        let handle = std::thread::spawn(move || {
            while !stopping.load(Ordering::Acquire) {
                let generation = super::super::wake::generation();
                let now = Instant::now();
                let rest = match uploader.tick(now) {
                    Tick::Progress => Duration::ZERO,
                    Tick::Waiting(until) => until.saturating_duration_since(now).min(Duration::from_millis(50)),
                    Tick::Idle => Duration::from_millis(50),
                };
                while let Ok(reached) = barriers.try_recv() { let _ = reached.send(()); }
                if report.send(uploader.last_error().to_string()).is_err() {
                    return;
                }
                super::super::wake::wait(generation, rest);
            }
        });
        Self { reports, barrier, gates: apis.iter().map(|api| Arc::clone(&api.gate)).collect(), stop, handle: Some(handle) }
    }

    pub fn barrier(&self) -> bool {
        let (sent, reached) = mpsc::channel();
        self.barrier.send(sent).is_ok() && reached.recv_timeout(Duration::from_secs(10)).is_ok()
    }

    pub fn receipt(&self, within: Duration, runtime: u64, expected: &str) -> Result<(), String> {
        if self.until(within, |_| super::super::delivery::receipt_for(runtime) == expected) {
            Ok(())
        } else {
            Err(format!("final receipt missing after {within:?}: {expected}"))
        }
    }

    pub fn until(&self, within: Duration, mut done: impl FnMut(&str) -> bool) -> bool {
        let deadline = Instant::now() + within;
        loop {
            if Instant::now() >= deadline { return false; }
            match self.reports.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Ok(error) if done(&error) => return true,
                Ok(_) => {}
                Err(_) => return false,
            }
        }
    }
}

impl Drop for Driver {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        self.gates.iter().for_each(|gate| gate.release());
        super::super::wake::signal();
        if let Some(handle) = self.handle.take() {
            join_within(handle, "upload driver");
        }
    }
}

pub struct Threads {
    stop: Arc<AtomicBool>,
    gates: Vec<Arc<Gate>>,
    handles: Vec<JoinHandle<()>>,
}

impl Threads {
    pub fn new(apis: &[&Api]) -> Self {
        Self { stop: Arc::new(AtomicBool::new(true)), gates: apis.iter().map(|api| Arc::clone(&api.gate)).collect(), handles: Vec::new() }
    }

    pub fn running(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.stop)
    }

    pub fn attach(&mut self, handles: Vec<JoinHandle<()>>) {
        self.handles.extend(handles);
    }
}

impl Drop for Threads {
    fn drop(&mut self) {
        self.stop.store(false, Ordering::Release);
        self.gates.iter().for_each(|gate| gate.release());
        super::super::wake::signal();
        for handle in self.handles.drain(..) {
            join_within(handle, "telemetry");
        }
    }
}
