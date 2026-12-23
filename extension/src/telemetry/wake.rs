use std::sync::{Condvar, Mutex};
use std::time::Duration;

use crate::util::lock;

struct Pulse {
    generation: u64,
}

static PULSE: Mutex<Pulse> = Mutex::new(Pulse { generation: 0 });
static WAKE: Condvar = Condvar::new();

pub fn signal() {
    let mut pulse = lock(&PULSE);
    pulse.generation = pulse.generation.wrapping_add(1);
    WAKE.notify_all();
}

pub fn generation() -> u64 {
    lock(&PULSE).generation
}

pub fn wait(seen: u64, timeout: Duration) -> bool {
    let pulse = lock(&PULSE);
    if pulse.generation != seen {
        return true;
    }
    if timeout.is_zero() {
        return false;
    }
    let (pulse, _) = WAKE.wait_timeout(pulse, timeout).unwrap_or_else(|poisoned| poisoned.into_inner());
    pulse.generation != seen
}
