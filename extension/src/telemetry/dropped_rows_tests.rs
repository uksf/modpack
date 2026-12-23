use super::runtime_test::{install, uninstall};
use super::WriterState;
use crate::raw::Raw;

const FRAMED: &str = r##"[["#",2026,12,16,3600,0],["a"],["b"],["#",2026,12,16,3601,0],["c"]]"##;

fn dropped_after_one_batch(state: WriterState, tx: crossbeam_channel::Sender<super::Msg>) -> String {
    install(u64::MAX - 20, state, tx);
    let answer = super::telemetry(Raw("[2026,12,16,3600,0]".into()), Raw(FRAMED.into()));
    uninstall();
    answer
}

#[test]
fn a_rejected_batch_counts_rows_and_not_frame_markers() {
    let _runtime = super::runtime_lock();
    let (tx, _waiting) = crossbeam_channel::bounded(0);
    assert_eq!(dropped_after_one_batch(WriterState::Open, tx), "3", "full channel");
    let (tx, rx) = crossbeam_channel::bounded(1);
    drop(rx);
    assert_eq!(dropped_after_one_batch(WriterState::Open, tx), "3", "disconnected writer");
    let (tx, _waiting) = crossbeam_channel::bounded(1);
    assert_eq!(dropped_after_one_batch(WriterState::Sealed, tx), "3", "runtime not open");
}
