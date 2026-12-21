use std::collections::VecDeque;
use std::sync::atomic::Ordering;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::OnceLock;
use std::thread;
use std::time::{Duration, Instant};

use super::{PendingEvent, RetryQueue, ACKNOWLEDGED_MAX_BACKOFF};
use crate::delivery::{event_type, set_outcome, Outcome};
use crate::transport::{try_send, SendResult, ACKNOWLEDGED_REQUEST_TIMEOUT, ORDINARY_REQUEST_TIMEOUT};

pub fn next_backoff(current: Duration) -> Duration {
    [2, 5, 10, 30, 60]
        .into_iter()
        .map(Duration::from_secs)
        .find(|step| current < *step)
        .unwrap_or(Duration::from_secs(60))
}

impl RetryQueue {
    pub(super) fn run(&self, receiver: Receiver<PendingEvent>, stopped_at: &OnceLock<Instant>) {
        let mut buffer: VecDeque<PendingEvent> = VecDeque::with_capacity(self.capacity);

        loop {
            let timeout = self.next_wake(&buffer).map_or(Duration::from_secs(1), |at| at.saturating_duration_since(Instant::now()).max(Duration::from_millis(1)));
            match receiver.recv_timeout(timeout) {
                Ok(pending) => self.accept(&mut buffer, pending),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => break,
            }

            self.send_due(&mut buffer, stopped_at);
        }

        self.drain_after_stop(&mut buffer, stopped_at);
        for pending in buffer.drain(..) {
            self.finish(&pending, Outcome::Lost);
        }
        self.len.store(0, Ordering::Relaxed);
    }

    fn accept(&self, buffer: &mut VecDeque<PendingEvent>, mut pending: PendingEvent) {
        if self.receipts {
            let (save_id, body_sha256) = crate::save_send::identity(pending.seq, &pending.body);
            pending.save_id = save_id;
            pending.body_sha256 = body_sha256;
        }
        if buffer.len() >= self.capacity {
            log::warn!("Retry queue full ({}), dropping oldest event", self.capacity);
            if let Some(dropped) = buffer.pop_front() {
                self.finish(&dropped, Outcome::Lost);
            }
        }
        buffer.push_back(pending);
        self.len.store(buffer.len(), Ordering::Relaxed);
    }

    fn drain_after_stop(&self, buffer: &mut VecDeque<PendingEvent>, stopped_at: &OnceLock<Instant>) {
        let deadline = self.drain_deadline(stopped_at);
        while let Some(wake) = self.next_wake(buffer)
            && deadline.is_none_or(|deadline| Instant::now() < deadline)
        {
            thread::sleep(deadline.map_or(wake, |deadline| wake.min(deadline)).saturating_duration_since(Instant::now()));
            self.send_due(buffer, stopped_at);
        }
        if !buffer.is_empty() {
            log::warn!("Dropping {} undelivered events {} s after stop", buffer.len(), self.drain_after_stop.as_secs());
        }
    }

    fn drain_deadline(&self, stopped_at: &OnceLock<Instant>) -> Option<Instant> {
        if self.tracked() {
            return None;
        }
        stopped_at.get().map(|stopped| *stopped + self.drain_after_stop)
    }

    fn send_due(&self, buffer: &mut VecDeque<PendingEvent>, stopped_at: &OnceLock<Instant>) {
        let drain_deadline = self.drain_deadline(stopped_at);
        for _ in 0..buffer.len() {
            let now = Instant::now();
            if !self.tracked() && drain_deadline.is_some_and(|deadline| now >= deadline) {
                break;
            }
            let Some(pending) = buffer.pop_front() else { break };
            let deadline = self.give_up_after.map(|limit| pending.queued_at + limit);
            if deadline.is_some_and(|deadline| now >= deadline) {
                self.finish(&pending, Outcome::Lost);
                continue;
            }
            if pending.next_attempt > now {
                if self.tracked() {
                    buffer.push_back(pending);
                    continue;
                }
                buffer.push_front(pending);
                break;
            }
            self.len.store(buffer.len(), Ordering::Relaxed);

            let timeout = match (deadline, drain_deadline) {
                (Some(deadline), _) => deadline.saturating_duration_since(now).min(ACKNOWLEDGED_REQUEST_TIMEOUT),
                (None, Some(drain)) => drain.saturating_duration_since(now).min(ORDINARY_REQUEST_TIMEOUT),
                (None, None) => ORDINARY_REQUEST_TIMEOUT,
            };
            if self.deliver(&pending, timeout) {
                continue;
            }

            let backoff = if self.tracked() { next_backoff(pending.backoff).min(ACKNOWLEDGED_MAX_BACKOFF) } else { next_backoff(pending.backoff) };
            let retry_at = Instant::now() + backoff;
            let next_attempt = deadline.map_or(retry_at, |deadline| retry_at.min(deadline));
            let retry = PendingEvent { next_attempt, backoff, ..pending };
            if self.tracked() {
                buffer.push_back(retry);
                continue;
            }
            buffer.push_front(retry);
            break;
        }
        self.len.store(buffer.len(), Ordering::Relaxed);
    }

    fn deliver(&self, pending: &PendingEvent, timeout: Duration) -> bool {
        let result = if self.receipts {
            crate::save_send::try_send(&self.url, &pending.body, &pending.enqueue_at, &pending.save_id, &pending.body_sha256, timeout)
        } else {
            try_send(&self.url, &pending.body, &pending.enqueue_at, timeout)
        };
        let outcome = match result {
            SendResult::Delivered => Outcome::Delivered,
            SendResult::Rejected => Outcome::Rejected,
            SendResult::Unconfirmed => Outcome::Unconfirmed,
            SendResult::Failed => return false,
        };
        self.finish(pending, outcome);
        true
    }

    fn finish(&self, pending: &PendingEvent, outcome: Outcome) {
        if !self.tracked() {
            return;
        }
        set_outcome(pending.seq, outcome);
        match outcome {
            Outcome::Lost => log::error!(
                "{} lost after {} s: seq {}, enqueued {}",
                event_type(&pending.body),
                pending.queued_at.elapsed().as_secs(),
                pending.seq,
                pending.enqueue_at
            ),
            Outcome::Rejected => log::error!("{} rejected by the API: seq {}", event_type(&pending.body), pending.seq),
            _ => {}
        }
    }

    fn next_wake(&self, buffer: &VecDeque<PendingEvent>) -> Option<Instant> {
        if self.tracked() {
            return buffer.iter().map(|pending| pending.next_attempt).min();
        }
        buffer.front().map(|pending| pending.next_attempt)
    }
}
