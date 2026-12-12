use std::sync::Mutex;

struct Warned {
    keys: Vec<(String, String)>,
    lines: Vec<String>,
}

static WARNED: Mutex<Warned> = Mutex::new(Warned { keys: Vec::new(), lines: Vec::new() });

pub fn once(run: &str, producer: &str, limit: u32) {
    let mut warned = lock();
    if warned.keys.iter().any(|(seen_run, seen_producer)| seen_run == run && seen_producer == producer) {
        return;
    }
    warned.keys.push((run.to_string(), producer.to_string()));
    let line = format!("segment limit run={run} producer={producer} limit={limit}");
    warned.lines.push(line.clone());
    log::warn!("telemetry {line}");
}

pub fn status_field() -> String {
    let mut warned = lock();
    let lines = std::mem::take(&mut warned.lines);
    lines.join(" | ")
}

fn lock() -> std::sync::MutexGuard<'static, Warned> {
    WARNED.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}
