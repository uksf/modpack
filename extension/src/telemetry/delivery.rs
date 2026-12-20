use std::sync::{Mutex, MutexGuard};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SealId {
    pub run: String,
    pub producer: String,
    pub seg_no: u32,
    pub sha: String,
}

struct State {
    runtime: u64,
    run: String,
    producer: String,
    expected: Option<SealId>,
    latest: Option<(SealId, String)>,
}

static STATE: Mutex<State> = Mutex::new(State { runtime: 0, run: String::new(), producer: String::new(), expected: None, latest: None });

pub fn bind_runtime(runtime: u64, run: &str, producer: &str) {
    *lock() = State { runtime, run: run.to_string(), producer: producer.to_string(), expected: None, latest: None };
}

pub fn expect(runtime: u64, id: SealId) {
    let wake = {
        let mut state = lock();
        if state.runtime == runtime {
            state.expected = Some(id);
            true
        } else {
            false
        }
    };
    if wake {
        super::wake::signal();
    }
}

pub fn outstanding() -> Option<SealId> {
    let state = lock();
    let expected = state.expected.as_ref()?;
    let receipted = state.latest.as_ref().is_some_and(|(id, _)| id == expected);
    if receipted { None } else { Some(expected.clone()) }
}

pub fn note(id: SealId, body: &str) {
    if id.sha.is_empty() || body.is_empty() {
        return;
    }
    let mut state = lock();
    if id.run != state.run || id.producer != state.producer {
        return;
    }
    if state.latest.as_ref().is_some_and(|(kept, _)| kept.seg_no > id.seg_no) {
        return;
    }
    state.latest = Some((id, body.to_string()));
}

pub fn receipt_for(runtime: u64) -> String {
    let state = lock();
    if state.runtime != runtime {
        return String::new();
    }
    match (&state.expected, &state.latest) {
        (Some(expected), Some((id, body))) if expected == id => body.clone(),
        _ => String::new(),
    }
}

fn lock() -> MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}
