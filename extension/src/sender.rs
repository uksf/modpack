use std::sync::atomic::AtomicUsize;
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use crate::delivery::{set_outcome, Outcome};

pub use crate::backoff::next_backoff;
pub use crate::lanes::{flush, queue_event, start, stop};

pub const MAX_QUEUE_SIZE: usize = 1000;
pub const ACKNOWLEDGED_GIVE_UP_AFTER: Duration = Duration::from_secs(120);
pub const FLUSH_TIMEOUT: Duration = Duration::from_secs(10);
pub(super) const ACKNOWLEDGED_MAX_BACKOFF: Duration = Duration::from_secs(5);
const ORDINARY_DRAIN_AFTER_STOP: Duration = Duration::from_secs(10);

pub(super) enum Message {
    Enqueue(PendingEvent),
    Flush(Sender<()>),
}

pub(super) struct PendingEvent {
    pub(super) seq: u64,
    pub(super) body: String,
    pub(super) enqueue_at: String,
    pub(super) queued_at: Instant,
    pub(super) next_attempt: Instant,
    pub(super) backoff: Duration,
    pub(super) save_id: String,
    pub(super) body_sha256: String,
}

type StoppedAt = Arc<OnceLock<Instant>>;

struct Worker {
    inbound: Sender<Message>,
    stopped_at: StoppedAt,
}

pub struct RetryQueue {
    pub(super) url: String,
    pub(super) capacity: usize,
    pub(super) base_backoff: Duration,
    pub(super) give_up_after: Option<Duration>,
    pub(super) drain_after_stop: Duration,
    pub(super) receipts: bool,
    worker: Mutex<Option<Worker>>,
    pub(super) len: AtomicUsize,
}

impl RetryQueue {
    pub fn new(url: String, capacity: usize, base_backoff: Duration) -> Arc<Self> {
        Self::build(url, capacity, base_backoff, None, false)
    }

    pub fn acknowledged(url: String, capacity: usize, base_backoff: Duration, give_up_after: Duration) -> Arc<Self> {
        Self::build(url, capacity, base_backoff, Some(give_up_after), false)
    }

    pub fn saves(url: String, capacity: usize, base_backoff: Duration, give_up_after: Duration) -> Arc<Self> {
        Self::build(url, capacity, base_backoff, Some(give_up_after), true)
    }

    fn build(url: String, capacity: usize, base_backoff: Duration, give_up_after: Option<Duration>, receipts: bool) -> Arc<Self> {
        Arc::new(Self {
            url,
            capacity,
            base_backoff,
            give_up_after,
            drain_after_stop: ORDINARY_DRAIN_AFTER_STOP,
            receipts,
            worker: Mutex::new(None),
            len: AtomicUsize::new(0),
        })
    }

    #[cfg(test)]
    pub fn draining_for(url: String, capacity: usize, base_backoff: Duration, give_up_after: Option<Duration>, drain_after_stop: Duration) -> Arc<Self> {
        let mut queue = Self::build(url, capacity, base_backoff, give_up_after, false);
        Arc::get_mut(&mut queue).expect("fresh queue").drain_after_stop = drain_after_stop;
        queue
    }

    pub(super) fn tracked(&self) -> bool {
        self.give_up_after.is_some()
    }

    pub fn start(self: &Arc<Self>) {
        let (inbound, receiver) = mpsc::channel::<Message>();
        let stopped_at: StoppedAt = Arc::new(OnceLock::new());
        if let Ok(mut guard) = self.worker.lock() {
            *guard = Some(Worker { inbound, stopped_at: Arc::clone(&stopped_at) });
        }
        let this = Arc::clone(self);
        thread::spawn(move || this.run(receiver, &stopped_at));
    }

    pub fn enqueue(&self, seq: u64, body: String, enqueue_at: String) {
        if self.tracked() {
            set_outcome(seq, Outcome::Pending);
        }
        let now = Instant::now();
        let (save_id, body_sha256) = crate::save_send::identity(self.receipts, seq, &body);
        let pending = PendingEvent {
            seq,
            body,
            enqueue_at,
            queued_at: now,
            next_attempt: now,
            backoff: self.base_backoff,
            save_id,
            body_sha256,
        };
        let sent = self.worker.lock().ok().and_then(|guard| guard.as_ref().map(|worker| worker.inbound.send(Message::Enqueue(pending)).is_ok()));
        if self.tracked() && sent != Some(true) {
            set_outcome(seq, Outcome::Lost);
        }
    }

    pub fn flush(&self, timeout: Duration) -> bool {
        let (ack_tx, ack_rx) = mpsc::channel();
        let sent = self
            .worker
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().map(|worker| worker.inbound.send(Message::Flush(ack_tx)).is_ok()))
            .unwrap_or(false);
        sent && ack_rx.recv_timeout(timeout).is_ok()
    }

    pub fn stop(&self) {
        if let Ok(mut guard) = self.worker.lock()
            && let Some(worker) = guard.take()
        {
            let _ = worker.stopped_at.set(Instant::now());
        }
    }

    #[cfg(test)]
    pub fn buffer_len(&self) -> usize {
        self.len.load(std::sync::atomic::Ordering::Relaxed)
    }
}

#[path = "queue_worker.rs"]
mod queue_worker;

#[cfg(test)]
#[path = "sender_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "sender_lifecycle_tests.rs"]
mod lifecycle_tests;

#[cfg(test)]
#[path = "sender_receipt_tests.rs"]
mod receipt_tests;
