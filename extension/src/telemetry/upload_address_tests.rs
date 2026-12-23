use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use super::super::delivery::{self, SealId};
use super::super::format;
use super::super::identity;
use super::super::receipt_server::{DroppingServer, ReceiptServer};
use super::super::upload_pace::{self, Pace};
use super::super::uploader::Uploader;
use super::drain_fixture::{failures, until_settled};
use crate::test_log;

const WITHIN: Duration = Duration::from_secs(10);
const NEVER_RECOVERS: usize = usize::MAX;

struct Spool {
    root: crate::test_dir::TestDir,
    uploader: Uploader,
    clock: Arc<Mutex<Instant>>,
    start: Instant,
    pace: Pace,
    generation: u64,
}

fn spool(name: &str) -> Spool {
    let root = crate::test_dir::TestDir::new(&format!("uksf-address-{name}"));
    let start = Instant::now();
    let clock = Arc::new(Mutex::new(start));
    let read = Arc::clone(&clock);
    let mut uploader = Uploader::new(root.to_path_buf()).with_clock(move || *read.lock().unwrap());
    uploader.place(&root, &identity::for_role("client").unwrap());
    uploader.configure("client", "http://127.0.0.1:9");
    let pace = Pace::new(start);
    let generation = pace.seen();
    Spool { root, uploader, clock, start, pace, generation }
}

impl Spool {
    fn plant(&self, run: &str, base: &str, age_seconds: u64) -> PathBuf {
        let dir = identity::producer_dir(&self.root, &identity::for_role("client").unwrap(), run, "1");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("upload.credential"), format!("{base}\ntoken")).unwrap();
        let path = dir.join("000001.seg.gz");
        fs::write(&path, run).unwrap();
        let written = SystemTime::now() - Duration::from_secs(age_seconds);
        fs::File::options().write(true).open(&path).unwrap().set_modified(written).unwrap();
        path
    }

    fn at(&mut self, seconds: f64) -> Instant {
        let now = self.start + Duration::from_secs_f64(seconds);
        *self.clock.lock().unwrap() = now;
        now
    }

    fn settle(&mut self, seconds: f64, missing: impl FnMut(&Uploader) -> Option<String>) {
        let now = self.at(seconds);
        until_settled(&mut self.uploader, now, WITHIN, missing);
    }

    fn scans_at(&mut self, seconds: f64) -> bool {
        let now = self.at(seconds);
        upload_pace::service(&mut self.uploader, &mut self.pace, now, self.generation).is_some()
    }

    fn quiet_ticks(&mut self, seconds: f64) {
        let now = self.at(seconds);
        for _ in 0..50 {
            self.uploader.tick(now);
            std::thread::sleep(Duration::from_millis(2));
        }
    }
}

fn failed_attempts(server: &DroppingServer, wanted: usize, subject: String) -> impl FnMut(&Uploader) -> Option<String> + '_ {
    move |_| {
        let (seen, logged) = (server.connections(), failures(&subject));
        (seen < wanted || !logged.iter().any(|line| line.contains("Network Error"))).then(|| format!("attempt {wanted} did not fail for {subject}: connections={seen} logged={logged:?}"))
    }
}

fn gone(path: &Path) -> impl FnMut(&Uploader) -> Option<String> + '_ {
    move |_| path.exists().then(|| format!("{} was not uploaded: {:?}", path.display(), failures(path.display())))
}

#[test]
fn a_dead_address_holds_every_ordinary_file_and_recovers_at_the_retry_deadline() {
    let _runtime = super::super::runtime_lock();
    let server = DroppingServer::start(2);
    let mut spool = spool("dead");
    let old: Vec<PathBuf> = (1..=4).map(|index| spool.plant(&format!("dead-{index}"), &server.base(), 1000 - index)).collect();
    assert!(spool.scans_at(0.0), "the first scan did not run");
    spool.settle(0.0, failed_attempts(&server, 1, server.base()));
    spool.quiet_ticks(0.0);
    assert_eq!(server.connections(), 1, "a file of a held address was sent at once");
    spool.quiet_ticks(1.9);
    assert_eq!(server.connections(), 1, "a file of a held address was sent before the 2 s hold ended");
    let second_hold_end = spool.start + Duration::from_secs(7);
    spool.settle(2.0, |uploader| {
        let held = uploader.address_deadline(&server.base());
        (held != Some(second_hold_end)).then(|| format!("attempt 2 did not hold the address for 5 s: {held:?}"))
    });
    spool.quiet_ticks(6.9);
    assert_eq!(server.connections(), 2, "the second hold was shorter than 5 s");
    assert!(spool.scans_at(6.95), "the scan before the deadline did not run");
    assert!(spool.scans_at(7.0), "the end of the address hold did not wake the scheduler");
    for path in &old {
        spool.settle(7.0, gone(path));
    }
    let warned = test_log::lines(&["WARN telemetry upload", &server.base()]);
    assert_eq!(warned.len(), 1, "{warned:?}");
    assert_eq!(test_log::lines(&["INFO telemetry upload works again", &server.base()]).len(), 1);
}

#[test]
fn a_dead_address_does_not_hold_a_healthy_address() {
    let _runtime = super::super::runtime_lock();
    let dead = DroppingServer::start(NEVER_RECOVERS);
    let healthy = ReceiptServer::committed();
    let mut spool = spool("healthy");
    for index in 1..=3 {
        spool.plant(&format!("healthy-dead-{index}"), &dead.base(), 1000 - index);
    }
    let sent: Vec<PathBuf> = (1..=2).map(|index| spool.plant(&format!("healthy-live-{index}"), &healthy.base(), 10 - index)).collect();
    for path in &sent {
        spool.settle(0.0, gone(path));
    }
    assert_eq!(healthy.count(), 2);
    assert_eq!(dead.connections(), 1, "the dead address was tried again while it was held");
}

#[test]
fn an_http_failure_does_not_hold_the_address() {
    let _runtime = super::super::runtime_lock();
    let server = ReceiptServer::start(|_, _| (500, String::new()));
    let mut spool = spool("http");
    for index in 1..=3 {
        spool.plant(&format!("http-{index}"), &server.base(), 1000 - index);
    }
    spool.settle(0.0, |_| (server.count() < 3).then(|| format!("only {} of 3 files were tried", server.count())));
}

#[test]
fn the_final_seal_passes_an_address_hold_and_keeps_its_own_retry() {
    let runtime = super::super::runtime_lock();
    let server = DroppingServer::start(2);
    let mut spool = spool("final");
    let old = spool.plant("final-old", &server.base(), 1000);
    let other = spool.plant("final-other", &server.base(), 999);
    delivery::bind_runtime(u64::MAX - 81, "final-seal", "1");
    spool.settle(0.0, failed_attempts(&server, 1, server.base()));
    let seal = spool.plant("final-seal", &server.base(), 1);
    delivery::expect(u64::MAX - 81, SealId { run: "final-seal".into(), producer: "1".into(), seg_no: 1, sha: format::hex(&format::sha256(b"final-seal")) });
    spool.settle(0.0, failed_attempts(&server, 2, seal.display().to_string()));
    spool.quiet_ticks(0.0);
    assert_eq!(server.connections(), 2, "the failed final seal did not hold for its own 2 s");
    spool.settle(2.0, gone(&seal));
    assert!(delivery::receipt_for(u64::MAX - 81).contains("committed"), "no receipt for {}", seal.display());
    spool.settle(2.0, gone(&old));
    spool.settle(2.0, gone(&other));
    drop(runtime);
}
