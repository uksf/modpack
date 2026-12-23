use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;

use crate::util::lock;

#[path = "upload_workers.rs"]
mod workers;

#[cfg(test)]
pub use workers::nudge_retention;
#[cfg(test)]
use workers::{clock_pending, launch_workers};

#[derive(Clone)]
pub struct Config {
    pub root: PathBuf,
    pub base_url: String,
    pub role: String,
    pub server: String,
    pub slot: String,
    pub launch: String,
}

impl Config {
    pub const fn new() -> Self {
        Self { root: PathBuf::new(), base_url: String::new(), role: String::new(), server: String::new(), slot: String::new(), launch: String::new() }
    }
}

static CONFIG: Mutex<Config> = Mutex::new(Config::new());
static STARTED: AtomicBool = AtomicBool::new(false);

#[cfg(test)]
pub fn workers_started() -> bool {
    STARTED.load(std::sync::atomic::Ordering::Acquire)
}

pub fn bind_owner(root: &std::path::Path, slot: &super::identity::Slot, role: &str) {
    {
        let mut config = lock(&CONFIG);
        config.root = root.to_path_buf();
        config.role = role.to_string();
        config.base_url = resolve_base(role);
        config.server = slot.server.clone();
        config.slot = slot.slot.clone();
        config.launch = slot.launch.clone();
    }
    workers::start_thread();
    super::wake::signal();
}

fn resolve_base(role: &str) -> String {
    if role == "client" { client_base() } else { crate::config::api_base_url().to_string() }
}

#[cfg(windows)]
fn client_base() -> String {
    crate::config::public_api_base_url()
}

#[cfg(not(windows))]
fn client_base() -> String {
    crate::config::api_base_url().to_string()
}

#[cfg(test)]
#[path = "upload_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "upload_address_tests.rs"]
mod upload_address_tests;

#[cfg(test)]
#[path = "upload_log_tests.rs"]
mod upload_log_tests;

#[cfg(test)]
#[path = "upload_status_tests.rs"]
mod upload_status_tests;

#[cfg(test)]
#[path = "upload_wake_tests.rs"]
mod upload_wake_tests;

#[cfg(test)]
#[path = "upload_retry_tests.rs"]
mod upload_retry_tests;

#[cfg(test)]
#[path = "upload_hold_tests.rs"]
mod upload_hold_tests;

#[cfg(test)]
#[path = "upload_drain_tests.rs"]
mod upload_drain_tests;

#[cfg(test)]
#[path = "upload_drain_backlog_tests.rs"]
mod upload_drain_backlog_tests;

#[cfg(test)]
#[path = "upload_flight_tests.rs"]
mod upload_flight_tests;

#[cfg(test)]
#[path = "drain_fixture.rs"]
pub(super) mod drain_fixture;
