use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::parse;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Slot {
    pub server: String,
    pub slot: String,
    pub launch: String,
}

pub fn for_role(role: &str) -> Result<Slot, &'static str> {
    if let Some(slot) = resolve() {
        return Ok(slot);
    }
    if role == "client" {
        return Ok(client_local());
    }
    Err("slot unknown")
}

pub fn resolve() -> Option<Slot> {
    from_args(std::env::args()).or_else(from_env)
}

pub fn from_args<I, S>(args: I) -> Option<Slot>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut server = None;
    let mut slot = None;
    let mut launch = None;
    for arg in args {
        let arg = arg.as_ref();
        if let Some(value) = arg.strip_prefix("-uksfTelemetryServer=") {
            server = Some(value.to_string());
        } else if let Some(value) = arg.strip_prefix("-uksfTelemetrySlot=") {
            slot = Some(value.to_string());
        } else if let Some(value) = arg.strip_prefix("-uksfTelemetryLaunch=") {
            launch = Some(value.to_string());
        }
    }
    checked(server?, slot?, launch?)
}

pub fn slot_dir(root: &Path, slot: &Slot) -> PathBuf {
    root.join("v3").join(&slot.server).join(&slot.slot)
}

pub fn launch_dir(root: &Path, slot: &Slot) -> PathBuf {
    slot_dir(root, slot).join(&slot.launch)
}

pub fn producer_dir(root: &Path, slot: &Slot, run: &str, producer: &str) -> PathBuf {
    launch_dir(root, slot).join(run).join(producer)
}

fn from_env() -> Option<Slot> {
    checked(
        std::env::var("UKSF_TELEMETRY_SERVER").ok()?,
        std::env::var("UKSF_TELEMETRY_SLOT").ok()?,
        std::env::var("UKSF_TELEMETRY_LAUNCH").ok()?,
    )
}

fn checked(server: String, slot: String, launch: String) -> Option<Slot> {
    if parse::safe_id(&server) && parse::safe_id(&launch) && slot_ok(&slot) {
        Some(Slot { server, slot, launch })
    } else {
        None
    }
}

fn slot_ok(slot: &str) -> bool {
    slot == "dedi" || slot == "client" || slot.strip_prefix("hc-").is_some_and(|index| !index.is_empty() && index.bytes().all(|byte| byte.is_ascii_digit()))
}

fn client_local() -> Slot {
    static LAUNCH: Mutex<Option<String>> = Mutex::new(None);
    let mut guard = LAUNCH.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if guard.is_none() {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|duration| duration.as_nanos()).unwrap_or(0);
        *guard = Some(format!("c{nanos:x}{:x}", std::process::id()));
    }
    Slot {
        server: "local".to_string(),
        slot: "client".to_string(),
        launch: guard.clone().unwrap_or_default(),
    }
}

#[cfg(test)]
#[path = "launch_identity_tests.rs"]
mod launch_identity_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_is_v3_server_slot_launch_run_producer() {
        let slot = Slot { server: "srv".to_string(), slot: "dedi".to_string(), launch: "abc".to_string() };
        assert_eq!(
            producer_dir(Path::new("uksf_telemetry"), &slot, "run1", "1"),
            Path::new("uksf_telemetry").join("v3").join("srv").join("dedi").join("abc").join("run1").join("1")
        );
    }

    #[test]
    fn launcher_arguments_set_the_slot() {
        let slot = from_args(["arma3server_x64.exe", "-port=2302", "-uksfTelemetryServer=srv", "-uksfTelemetrySlot=hc-0", "-uksfTelemetryLaunch=abc"]).unwrap();
        assert_eq!(slot.server, "srv");
        assert_eq!(slot.slot, "hc-0");
        assert_eq!(slot.launch, "abc");
    }

    #[test]
    fn unsafe_identity_is_rejected() {
        assert!(from_args(["-uksfTelemetryServer=../x", "-uksfTelemetrySlot=dedi", "-uksfTelemetryLaunch=abc"]).is_none());
        assert!(from_args(["-uksfTelemetryServer=srv", "-uksfTelemetrySlot=hc", "-uksfTelemetryLaunch=abc"]).is_none());
        assert!(from_args(std::iter::empty::<&str>()).is_none());
    }
}
