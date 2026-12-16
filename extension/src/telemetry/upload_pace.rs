use std::time::{Duration, Instant};

use super::uploader::{Tick, Uploader};

pub const FALLBACK: Duration = Duration::from_secs(5);
const CONTINUE: Duration = Duration::from_millis(20);

pub struct Pace {
    seen: u64,
    next_fallback: Instant,
    soon: Option<Instant>,
    retry: Option<Instant>,
    #[cfg(test)]
    scans: u64,
}

impl Pace {
    pub fn new(now: Instant) -> Self {
        Self {
            seen: super::wake::generation(),
            next_fallback: now,
            soon: None,
            retry: None,
            #[cfg(test)]
            scans: 0,
        }
    }

    #[cfg(test)]
    pub fn scans(&self) -> u64 {
        self.scans
    }

    pub fn seen(&self) -> u64 {
        self.seen
    }

    pub fn due(&self, now: Instant, generation: u64) -> bool {
        generation != self.seen || self.soon.is_some_and(|until| now >= until) || now >= self.next_fallback || self.retry.is_some_and(|until| now >= until)
    }

    pub fn deadline(&self, now: Instant) -> Instant {
        let mut at = self.next_fallback;
        if let Some(until) = self.soon {
            at = at.min(until);
        }
        if let Some(until) = self.retry {
            at = at.min(until);
        }
        at.max(now)
    }

    pub fn after_scan(&mut self, now: Instant, progressed: bool, generation: u64, waiting: Option<Instant>, deadlines: &[Instant]) {
        #[cfg(test)]
        {
            self.scans += 1;
        }
        self.seen = generation;
        self.next_fallback = now + FALLBACK;
        self.soon = if progressed { Some(now + CONTINUE) } else { None };
        self.retry = deadlines.iter().copied().chain(waiting).filter(|until| *until > now).min();
    }

    pub fn missed(&mut self, now: Instant) {
        self.soon = Some(now);
    }
}

pub fn service(uploader: &mut Uploader, pace: &mut Pace, now: Instant, generation: u64) -> Option<Tick> {
    if !pace.due(now, generation) {
        return None;
    }
    let tick = uploader.tick(now);
    let waiting = match tick {
        Tick::Waiting(until) => Some(until),
        Tick::Progress | Tick::Idle => None,
    };
    pace.after_scan(now, matches!(tick, Tick::Progress), generation, waiting, &uploader.deadlines());
    Some(tick)
}
