use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::Ordering;

use super::{Msg, Runtime, Shared, NEXT_RUNTIME, RUNTIME};
use crate::raw::Raw;

const FRAMED: &str = r##"[["#",2026,12,16,3600,0],["a"],["b"],["#",2026,12,16,3601,0],["c"]]"##;

fn dropped_after_one_batch(state: &str, channel: (crossbeam_channel::Sender<Msg>, Option<crossbeam_channel::Receiver<Msg>>)) -> String {
    let shared = Arc::new(Shared::new());
    shared.set_state(state);
    let (tx, rx) = channel;
    *RUNTIME.lock().unwrap() = Some(Runtime { id: NEXT_RUNTIME.fetch_add(1, Ordering::Relaxed), tx, shared, dir: PathBuf::new() });
    let answer = super::telemetry(Raw("[2026,12,16,3600,0]".into()), Raw(FRAMED.into()));
    *RUNTIME.lock().unwrap() = None;
    drop(rx);
    answer
}

#[test]
fn a_rejected_batch_counts_rows_and_not_frame_markers() {
    let _runtime = super::runtime_lock();
    let (tx, rx) = crossbeam_channel::bounded(0);
    assert_eq!(dropped_after_one_batch("open", (tx, Some(rx))), "3", "full channel");
    let (tx, rx) = crossbeam_channel::bounded(1);
    drop(rx);
    assert_eq!(dropped_after_one_batch("open", (tx, None)), "3", "disconnected writer");
    let (tx, rx) = crossbeam_channel::bounded(1);
    assert_eq!(dropped_after_one_batch("sealed", (tx, Some(rx))), "3", "runtime not open");
}
