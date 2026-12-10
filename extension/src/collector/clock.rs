use std::sync::Mutex;

struct Sample {
    offset_ms: i64,
    rtt_ms: u32,
    known: bool,
    taken: u32,
}

static CLOCK: Mutex<Sample> = Mutex::new(Sample {
    offset_ms: 0,
    rtt_ms: 0,
    known: false,
    taken: 0,
});

pub fn snapshot() -> (i64, u32) {
    let sample = CLOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    (sample.offset_ms, sample.rtt_ms)
}

pub fn store(offset_ms: i64, rtt_ms: u32) {
    let mut sample = CLOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    sample.offset_ms = offset_ms;
    sample.rtt_ms = rtt_ms;
    sample.known = true;
    sample.taken = sample.taken.saturating_add(1);
}

pub fn prefer(current: Option<(i64, u32)>, sample: (i64, u32)) -> (i64, u32) {
    match current {
        Some(kept) if kept.1 <= sample.1 => kept,
        _ => sample,
    }
}

pub fn measure(local_before_ms: i64, local_after_ms: i64, server_utc_ms: i64) -> (i64, u32) {
    let rtt = local_after_ms.saturating_sub(local_before_ms);
    let rtt_ms = u32::try_from(rtt).unwrap_or(u32::MAX);
    let mid = local_before_ms + rtt / 2;
    (server_utc_ms - mid, rtt_ms)
}

pub fn parse_utc_ms(body: &str) -> Option<i64> {
    serde_json::from_str::<serde_json::Value>(body).ok()?.get("utcMs")?.as_i64()
}

pub fn utc_now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|duration| i64::try_from(duration.as_millis()).unwrap_or(i64::MAX)).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lowest_round_trip_sample_is_kept() {
        let slow = measure(1_000, 1_100, 5_000);
        let fast = measure(2_000, 2_010, 6_000);
        assert_eq!(slow, (3_950, 100));
        assert_eq!(fast, (3_995, 10));
        assert_eq!(prefer(Some(slow), fast), fast);
        assert_eq!(prefer(Some(fast), slow), fast);
    }

    #[test]
    fn time_body_is_the_server_utc_millis() {
        assert_eq!(parse_utc_ms(r#"{"utcMs":1710000000000}"#), Some(1_710_000_000_000));
        assert_eq!(parse_utc_ms("{}"), None);
    }
}
