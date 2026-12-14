use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

fn temp(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("uksf-open-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&path);
    fs::create_dir_all(&path).unwrap();
    path
}

fn place(slot: &str) -> super::super::identity::Slot {
    super::super::identity::Slot { server: "srv".into(), slot: slot.into(), launch: "launch-a".into() }
}

fn producer(root: &Path, slot: &str, run: &str) -> PathBuf {
    super::super::identity::producer_dir(root, &place(slot), run, "1")
}

fn exe_root() -> PathBuf {
    std::env::current_exe().unwrap().parent().unwrap().join("uksf_telemetry")
}

#[test]
fn a_contended_slot_lock_is_busy_then_opens_after_release() {
    if let Ok(dir) = std::env::var("UKSF_F7_LOCK") {
        let result = super::telemetry_open(crate::raw::Raw("run1".into()), super::super::producer_id::ProducerId(1), crate::raw::Raw("server".into()));
        fs::write(Path::new(&dir).join("result"), result).unwrap();
        std::process::exit(0);
    }
    let root = temp("lock");
    let probe = root.join("probe");
    fs::create_dir_all(&probe).unwrap();
    let held = super::super::lock::SlotLock::acquire(&super::super::identity::slot_dir(&root, &place("hc-71"))).unwrap();
    let first = Command::new(std::env::current_exe().unwrap())
        .arg("a_contended_slot_lock_is_busy_then_opens_after_release")
        .env("UKSF_F7_LOCK", &probe)
        .env("UKSF_TELEMETRY_DIR", &root)
        .env("UKSF_TELEMETRY_SERVER", "srv")
        .env("UKSF_TELEMETRY_SLOT", "hc-71")
        .env("UKSF_TELEMETRY_LAUNCH", "launch-a")
        .output()
        .unwrap();
    let blocked = fs::read_to_string(probe.join("result")).unwrap_or_default();
    assert_eq!(blocked, "error: busy", "opener did not get the retryable busy result: {blocked:?} status {:?} stderr {}", first.status.code(), String::from_utf8_lossy(&first.stderr));
    drop(held);
    let _ = fs::remove_file(probe.join("result"));
    let second = Command::new(std::env::current_exe().unwrap())
        .arg("a_contended_slot_lock_is_busy_then_opens_after_release")
        .env("UKSF_F7_LOCK", &probe)
        .env("UKSF_TELEMETRY_DIR", &root)
        .env("UKSF_TELEMETRY_SERVER", "srv")
        .env("UKSF_TELEMETRY_SLOT", "hc-71")
        .env("UKSF_TELEMETRY_LAUNCH", "launch-a")
        .output()
        .unwrap();
    let opened = fs::read_to_string(probe.join("result")).unwrap_or_default();
    assert_eq!(opened, "ok", "opener did not open after the holder released: {opened:?} status {:?} stderr {}", second.status.code(), String::from_utf8_lossy(&second.stderr));
    let _ = fs::remove_dir_all(root);
}

fn probe_root() {
    let probe = std::env::var("UKSF_F7_ROOT").unwrap();
    let role = std::env::var("UKSF_F7_ROLE").unwrap();
    let run = std::env::var("UKSF_F7_RUN").unwrap();
    let opened = super::telemetry_open(crate::raw::Raw(run), super::super::producer_id::ProducerId(1), crate::raw::Raw(role));
    let token = crate::telemetry::telemetry_token(crate::raw::Raw("secret-token".into()));
    fs::write(Path::new(&probe).join("opened"), opened).unwrap();
    fs::write(Path::new(&probe).join("token"), token).unwrap();
    std::process::exit(0);
}

fn open_as(probe: &Path, role: &str, slot: &str, run: &str, passed: Option<&Path>, local: Option<&Path>) -> String {
    let _ = fs::remove_file(probe.join("opened"));
    let mut cmd = Command::new(std::env::current_exe().unwrap());
    cmd.arg("default_spool_root_follows_the_role")
        .env("UKSF_F7_ROOT", probe)
        .env("UKSF_F7_ROLE", role)
        .env("UKSF_F7_RUN", run)
        .env("UKSF_TELEMETRY_SERVER", "srv")
        .env("UKSF_TELEMETRY_SLOT", slot)
        .env("UKSF_TELEMETRY_LAUNCH", "launch-a")
        .env_remove("UKSF_TELEMETRY_DIR")
        .env_remove("LOCALAPPDATA");
    if let Some(dir) = passed {
        cmd.env("UKSF_TELEMETRY_DIR", dir);
    }
    if let Some(dir) = local {
        cmd.env("LOCALAPPDATA", dir);
    }
    let output = cmd.output().unwrap();
    let opened = fs::read_to_string(probe.join("opened")).unwrap_or_default();
    assert!(!opened.is_empty(), "child wrote no open result: status {:?} stderr {}", output.status.code(), String::from_utf8_lossy(&output.stderr));
    opened
}

#[test]
fn default_spool_root_follows_the_role() {
    if std::env::var("UKSF_F7_ROOT").is_ok() {
        probe_root();
    }
    let root = temp("root");
    let passed = root.join("api");
    let local = root.join("local");
    let probe = root.join("probe");
    fs::create_dir_all(&probe).unwrap();
    let server = open_as(&probe, "server", "dedi", "run-server", Some(&passed), Some(&local));
    assert_eq!(server, "ok", "{server}");
    assert!(producer(&passed, "dedi", "run-server").is_dir(), "server did not keep the API root");
    assert!(!producer(&local, "dedi", "run-server").exists(), "server used the per-user spool");
    let hc = open_as(&probe, "hc", "hc-3", "run-hc", Some(&passed), Some(&local));
    assert_eq!(hc, "ok", "{hc}");
    assert!(producer(&passed, "hc-3", "run-hc").is_dir(), "hc did not keep the API root");
    assert!(!producer(&local, "hc-3", "run-hc").exists(), "hc used the per-user spool");
    let client = open_as(&probe, "client", "client", "run-client", None, Some(&local));
    let per_user = local.join("UKSF").join("telemetry");
    if cfg!(windows) {
        assert_eq!(client, "ok", "{client}");
        assert!(producer(&per_user, "client", "run-client").is_dir(), "windows client did not use the per-user spool");
        assert!(!producer(&exe_root(), "client", "run-client").exists(), "windows client spooled beside the executable");
        let missing = open_as(&probe, "client", "client", "run-missing", None, None);
        assert_eq!(missing, "error: spool root", "{missing}");
        assert_ne!(fs::read_to_string(probe.join("token")).unwrap_or_default(), "ok", "unresolved client path stored a token");
        assert!(!producer(&exe_root(), "client", "run-missing").exists(), "unresolved client path fell back to the executable");
        assert!(!producer(&per_user, "client", "run-missing").exists(), "unresolved client path still opened a spool");
    } else {
        assert_eq!(client, "ok", "{client}");
        assert!(producer(&exe_root(), "client", "run-client").is_dir(), "linux client did not keep the executable root");
        let _ = fs::remove_dir_all(producer(&exe_root(), "client", "run-client"));
    }
    let _ = fs::remove_dir_all(root);
}
