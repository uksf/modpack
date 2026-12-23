use std::sync::{Mutex, Once};

static LINES: Mutex<Vec<String>> = Mutex::new(Vec::new());

struct Capture;

impl log::Log for Capture {
    fn enabled(&self, _: &log::Metadata) -> bool {
        true
    }

    fn log(&self, record: &log::Record) {
        LINES.lock().unwrap().push(format!("{} {}", record.level(), record.args()));
    }

    fn flush(&self) {}
}

pub fn install() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        log::set_logger(&Capture).expect("another logger was installed before the test capture");
        log::set_max_level(log::LevelFilter::Info);
    });
}

pub fn lines(parts: &[&str]) -> Vec<String> {
    LINES.lock().unwrap().iter().filter(|line| parts.iter().all(|part| line.contains(part))).cloned().collect()
}
