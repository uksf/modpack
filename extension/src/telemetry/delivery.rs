use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

#[derive(Clone, PartialEq, Eq, Hash)]
struct SealId {
    run: String,
    producer: String,
    seg_no: u32,
    sha: String,
}

struct State {
    expected: Option<SealId>,
    receipts: HashMap<SealId, String>,
}

static STATE: LazyLock<Mutex<State>> = LazyLock::new(|| Mutex::new(State { expected: None, receipts: HashMap::new() }));

pub fn reset() {
    let mut state = lock();
    state.expected = None;
    state.receipts.clear();
}

pub fn expect(run: &str, producer: &str, seg_no: u32, sha: &str) {
    if sha.is_empty() {
        return;
    }
    lock().expected = Some(id(run, producer, seg_no, sha));
}

pub fn note(run: &str, producer: &str, seg_no: u32, sha: &str, body: &str) {
    if sha.is_empty() || body.is_empty() {
        return;
    }
    lock().receipts.insert(id(run, producer, seg_no, sha), body.to_string());
}

pub fn flush_body() -> String {
    let state = lock();
    let Some(expected) = state.expected.clone() else { return String::new() };
    state.receipts.get(&expected).cloned().unwrap_or_default()
}

fn id(run: &str, producer: &str, seg_no: u32, sha: &str) -> SealId {
    SealId { run: run.to_string(), producer: producer.to_string(), seg_no, sha: sha.to_string() }
}

fn lock() -> std::sync::MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}
