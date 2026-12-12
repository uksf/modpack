use std::path::{Path, PathBuf};

pub fn resolve(role: &str) -> Result<PathBuf, &'static str> {
    let passed = std::env::var("UKSF_TELEMETRY_DIR").ok();
    let local = std::env::var("LOCALAPPDATA").ok();
    let exe = std::env::current_exe().ok().and_then(|path| path.parent().map(|dir| dir.to_path_buf())).unwrap_or_default();
    resolve_with(role, passed.as_deref(), local.as_deref(), &exe, cfg!(windows))
}

pub fn resolve_with(role: &str, passed: Option<&str>, local_app_data: Option<&str>, exe_dir: &Path, windows: bool) -> Result<PathBuf, &'static str> {
    if let Some(dir) = passed.filter(|dir| !dir.is_empty()) {
        return Ok(PathBuf::from(dir));
    }
    if role == "client" && windows {
        return per_user(local_app_data);
    }
    Ok(exe_dir.join("uksf_telemetry"))
}

fn per_user(local_app_data: Option<&str>) -> Result<PathBuf, &'static str> {
    let Some(base) = local_app_data.filter(|dir| !dir.is_empty()) else {
        return Err("spool root");
    };
    Ok(PathBuf::from(base).join("UKSF").join("telemetry"))
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use super::resolve_with;

    fn exe() -> &'static Path {
        Path::new("C:/game")
    }

    fn passed() -> PathBuf {
        PathBuf::from("D:/api-spool")
    }

    fn per_user() -> PathBuf {
        PathBuf::from("C:/Users/player/AppData/Local").join("UKSF").join("telemetry")
    }

    #[test]
    fn a_windows_client_defaults_to_the_per_user_spool() {
        let local = Some("C:/Users/player/AppData/Local");
        assert_eq!(resolve_with("client", None, local, exe(), true).unwrap(), per_user());
        assert!(resolve_with("client", None, None, exe(), true).is_err());
        assert!(resolve_with("client", None, Some(""), exe(), true).is_err());
        assert_eq!(resolve_with("client", Some("D:/api-spool"), local, exe(), true).unwrap(), passed());
    }

    #[test]
    fn a_server_and_hc_keep_the_root_the_api_passes() {
        let local = Some("C:/Users/player/AppData/Local");
        let api = Some("D:/api-spool");
        assert_eq!(resolve_with("server", api, local, exe(), true).unwrap(), passed());
        assert_eq!(resolve_with("hc", api, local, exe(), true).unwrap(), passed());
        assert_eq!(resolve_with("server", None, local, exe(), true).unwrap(), exe().join("uksf_telemetry"));
        assert_eq!(resolve_with("hc", None, local, exe(), true).unwrap(), exe().join("uksf_telemetry"));
        assert_eq!(resolve_with("server", Some(""), local, exe(), false).unwrap(), exe().join("uksf_telemetry"));
    }

    #[test]
    fn a_linux_client_keeps_the_executable_root() {
        let local = Some("C:/Users/player/AppData/Local");
        assert_eq!(resolve_with("client", None, local, exe(), false).unwrap(), exe().join("uksf_telemetry"));
        assert_eq!(resolve_with("client", Some("D:/api-spool"), local, exe(), false).unwrap(), passed());
    }
}
