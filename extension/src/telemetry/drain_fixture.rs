use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use super::super::format;
use super::super::receipt_server::receipt;
use super::super::uploader::Uploader;

pub fn until_settled(uploader: &mut Uploader, now: Instant, within: Duration, mut missing: impl FnMut(&Uploader) -> Option<String>) {
    let deadline = Instant::now() + within;
    loop {
        match missing(uploader) {
            None => return,
            Some(reason) if Instant::now() >= deadline => panic!("{reason}"),
            Some(_) => { uploader.tick(now); }
        }
    }
}

pub fn failures(subject: impl std::fmt::Display) -> Vec<String> {
    crate::test_log::lines(&["WARN telemetry upload failed for", &subject.to_string()])
}

pub fn failed_with(subject: impl std::fmt::Display, reason: &str) -> bool {
    let ending = format!("{subject}: {reason}");
    failures(subject).iter().any(|line| line.ends_with(&ending))
}

pub type Reply = fn(&str, usize, &str) -> (u16, String);

pub struct PreparePause {
    pub path: PathBuf,
    pub reached: mpsc::Sender<()>,
    pub release: Receiver<()>,
}

pub static LISTED: Mutex<Option<PreparePause>> = Mutex::new(None);

pub static PREPARE: Mutex<Option<PreparePause>> = Mutex::new(None);

pub fn prepared(path: &Path) {
    pause(&PREPARE, path);
}

pub fn listed(path: &Path) {
    pause(&LISTED, path);
}

fn pause(target: &Mutex<Option<PreparePause>>, path: &Path) {
    let pause = {
        let mut slot = target.lock().unwrap();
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
    stop: Arc<AtomicBool>,
    accept: Option<JoinHandle<()>>,
}

impl Api {
    pub fn start(held: fn(&str) -> bool, reply: Reply) -> Self {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let base = format!("http://127.0.0.1:{}", server.server_addr().to_ip().unwrap().port());
        let (reached_tx, reached) = mpsc::channel();
        let (gate, hits, stop) = (Arc::new(Gate::default()), Arc::new(Mutex::new(Vec::new())), Arc::new(AtomicBool::new(false)));
        let (gate_in, hits_in, stop_in) = (Arc::clone(&gate), Arc::clone(&hits), Arc::clone(&stop));
        let accept = std::thread::spawn(move || {
            let mut workers = Vec::new();
            while !stop_in.load(Ordering::Acquire) {
                let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(20)) else { continue };
                let (reached_tx, gate, hits) = (reached_tx.clone(), Arc::clone(&gate_in), Arc::clone(&hits_in));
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
                    let _ = request.respond(tiny_http::Response::from_string(text).with_status_code(status));
                }));
            }
            for worker in workers {
                join_within(worker, "HTTP request");
            }
        });
        Self { base, reached, gate, hits, stop, accept: Some(accept) }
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

pub struct Scan {
    pub started: Instant,
    pub paths: Vec<PathBuf>,
    pub launched: Vec<String>,
}

pub struct Driver {
    reports: Receiver<()>,
    scans: Receiver<Scan>,
    barrier: mpsc::Sender<mpsc::Sender<()>>,
    gates: Vec<Arc<Gate>>,
    stop: Arc<AtomicBool>,
    handles: Vec<JoinHandle<()>>,
}

impl Driver {
    pub fn start(uploader: Uploader, apis: &[&Api]) -> Self {
        Self::with_clock(uploader, String::new(), apis)
    }

    pub fn with_clock(uploader: Uploader, base: String, apis: &[&Api]) -> Self {
        let (report, reports) = mpsc::channel();
        let (scan_tx, scans) = mpsc::channel();
        let (barrier, barriers) = mpsc::channel::<mpsc::Sender<()>>();
        let stop = Arc::new(AtomicBool::new(true));
        let config = uploader.config;
        let handles = super::launch_workers(move || config.clone(), move || base.clone(), Arc::clone(&stop), move |uploader| {
            while let Ok(reached) = barriers.try_recv() { let _ = reached.send(()); }
            let _ = report.send(());
            let _ = scan_tx.send(Scan { started: uploader.scan_started(), paths: uploader.scan_paths().to_vec(), launched: uploader.launched().to_vec() });
        }).unwrap();
        Self { reports, scans, barrier, gates: apis.iter().map(|api| Arc::clone(&api.gate)).collect(), stop, handles }
    }

    pub fn barrier(&self) -> bool {
        let (sent, reached) = mpsc::channel();
        if self.barrier.send(sent).is_err() { return false; }
        super::super::wake::signal();
        reached.recv_timeout(Duration::from_secs(10)).is_ok()
    }

    pub fn launches(&self, within: Duration, mut done: impl FnMut(&[String]) -> bool) -> Result<Vec<String>, String> {
        let deadline = Instant::now() + within;
        let mut latest = Vec::new();
        loop {
            if Instant::now() >= deadline {
                return Err(format!("dispatch order missing after {within:?}: {latest:?}"));
            }
            match self.scans.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Ok(scan) => {
                    latest = scan.launched;
                    if done(&latest) { return Ok(latest); }
                }
                Err(error) => return Err(format!("dispatch order missing after {within:?}: {latest:?}: {error}")),
            }
        }
    }

    pub fn examined(&self, armed: Instant, path: &Path, within: Duration) -> Result<Scan, String> {
        let deadline = Instant::now() + within;
        loop {
            if Instant::now() >= deadline {
                return Err(format!("no scan after registration examined {}", path.display()));
            }
            match self.scans.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Ok(scan) if scan.started > armed && scan.paths.iter().any(|found| found == path) => return Ok(scan),
                Ok(_) => {}
                Err(error) => return Err(format!("no scan after registration examined {}: {error}", path.display())),
            }
        }
    }

    pub fn receipt(&self, within: Duration, runtime: u64, expected: &str) -> Result<(), String> {
        if self.until(within, || super::super::delivery::receipt_for(runtime) == expected) {
            Ok(())
        } else {
            Err(format!("final receipt missing after {within:?}: {expected}"))
        }
    }

    pub fn until(&self, within: Duration, mut done: impl FnMut() -> bool) -> bool {
        let deadline = Instant::now() + within;
        loop {
            if Instant::now() >= deadline { return false; }
            match self.reports.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Ok(()) if done() => return true,
                Ok(()) => {}
                Err(_) => return false,
            }
        }
    }
}

impl Drop for Driver {
    fn drop(&mut self) {
        self.stop.store(false, Ordering::Release);
        self.gates.iter().for_each(|gate| gate.release());
        super::super::wake::signal();
        super::workers::wake_clock();
        for handle in self.handles.drain(..) { join_within(handle, "telemetry"); }
    }
}
