use std::time::Duration;

pub fn next_backoff(current: Duration) -> Duration {
    [2, 5, 10, 30, 60]
        .into_iter()
        .map(Duration::from_secs)
        .find(|step| current < *step)
        .unwrap_or(Duration::from_secs(60))
}
