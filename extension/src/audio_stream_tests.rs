#![cfg(test)]

use crate::audio::{stream_ready, STREAM_FREQ, STREAM_PREBUFFER_MS};

#[test]
fn prebuffer_waits_then_starts_when_met() {
    let prebuffer = STREAM_FREQ as usize * STREAM_PREBUFFER_MS / 1000;
    assert!(!stream_ready(true, prebuffer - 1, prebuffer, 6));
    assert!(stream_ready(true, prebuffer, prebuffer, 0));
    assert!(stream_ready(false, 0, prebuffer, 1));
    assert!(!stream_ready(false, 0, prebuffer, 0));
}

#[test]
fn prebuffer_is_reachable_given_the_queue_ceiling() {
    let queue_ceiling_ms = 6 * 1000 / 50;
    assert!(
        STREAM_PREBUFFER_MS > queue_ceiling_ms,
        "prebuffer must exceed the {queue_ceiling_ms} ms queue ceiling for this regression to bite"
    );
    let prebuffer = STREAM_FREQ as usize * STREAM_PREBUFFER_MS / 1000;
    let fed_after_one_frame = STREAM_FREQ as usize * 750 / 1000;
    assert!(fed_after_one_frame >= prebuffer, "one 750 ms frame must satisfy the prebuffer");
}
