use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, Instant, SystemTime};

use super::upload::Config;

mod flight;
mod report;
mod tick;

struct Hold {
    until: Instant,
    backoff: Duration,
    reason: String,
}

impl Hold {
    fn after(previous: Option<&Hold>, now: Instant, reason: String) -> Self {
        let backoff = crate::util::next_backoff(previous.map_or(Duration::ZERO, |hold| hold.backoff));
        Self { until: now + backoff, backoff, reason }
    }
}

pub enum Tick {
    Progress,
    Waiting(Instant),
    Idle,
}

pub struct Uploader {
    pub config: Config,
    gated: bool,
    rejected: HashMap<PathBuf, Instant>,
    holds: HashMap<PathBuf, Hold>,
    addresses: HashMap<String, Hold>,
    folder_faults: HashMap<PathBuf, String>,
    cleanup: HashMap<PathBuf, String>,
    eligible: Option<Instant>,
    cursor: Option<(SystemTime, PathBuf)>,
    clock: Box<dyn Fn() -> Instant + Send>,
    flight: Option<flight::Flight>,
    final_flight: Option<flight::Flight>,
    #[cfg(test)]
    scan_started: Instant,
    #[cfg(test)]
    scan_paths: Vec<PathBuf>,
    #[cfg(test)]
    launched: Vec<String>,
}

impl Uploader {
    pub fn new(root: PathBuf) -> Self {
        Self {
            config: Config { root, role: "server".to_string(), ..Config::new() },
            gated: false,
            rejected: HashMap::new(),
            holds: HashMap::new(),
            addresses: HashMap::new(),
            folder_faults: HashMap::new(),
            cleanup: HashMap::new(),
            eligible: None,
            cursor: None,
            clock: Box::new(Instant::now),
            flight: None,
            final_flight: None,
            #[cfg(test)]
            scan_started: Instant::now(),
            #[cfg(test)]
            scan_paths: Vec::new(),
            #[cfg(test)]
            launched: Vec::new(),
        }
    }

    pub fn gated(mut self) -> Self {
        self.gated = true;
        self
    }

    #[cfg(test)]
    pub fn with_clock(mut self, clock: impl Fn() -> Instant + Send + 'static) -> Self {
        self.clock = Box::new(clock);
        self
    }

    #[cfg(test)]
    pub fn on_scan_clock(self) -> Self {
        let created = Instant::now();
        self.with_clock(move || created)
    }

    fn at(&self, scan: Instant) -> Instant {
        (self.clock)().max(scan)
    }

    #[cfg(test)]
    pub fn configure(&mut self, role: &str, base_url: &str) {
        self.config.role = role.to_string();
        self.config.base_url = base_url.trim_end_matches('/').to_string();
    }

    #[cfg(test)]
    pub fn place(&mut self, root: &std::path::Path, slot: &super::identity::Slot) {
        self.config.root = root.to_path_buf();
        self.config.server = slot.server.clone();
        self.config.slot = slot.slot.clone();
        self.config.launch = slot.launch.clone();
    }

    pub(super) fn deadlines(&self) -> Option<Instant> {
        self.eligible
    }

    #[cfg(test)]
    pub fn rejection_deadline(&self, dir: &std::path::Path) -> Option<Instant> {
        self.rejected.get(dir).copied()
    }

    #[cfg(test)]
    pub fn address_deadline(&self, base: &str) -> Option<Instant> {
        self.addresses.get(base).map(|hold| hold.until)
    }

    #[cfg(test)]
    pub fn launched(&self) -> &[String] {
        &self.launched
    }

    #[cfg(test)]
    pub fn scan_started(&self) -> Instant {
        self.scan_started
    }

    #[cfg(test)]
    pub fn scan_paths(&self) -> &[PathBuf] {
        &self.scan_paths
    }

    fn phase<T>(&self, action: impl FnOnce() -> T) -> Option<T> {
        if self.gated { super::owner::upload_phase(action) } else { Some(action()) }
    }
}
