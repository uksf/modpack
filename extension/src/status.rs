use std::sync::Mutex;

static STATUS: Mutex<Option<String>> = Mutex::new(None);

pub fn cache_status(sqf_data: &str) {
    if let Ok(mut guard) = STATUS.lock() {
        *guard = Some(sqf_data.to_string());
    }
}

pub fn get_status_sqf() -> Option<String> {
    STATUS.lock().ok()?.clone()
}

pub fn clear() {
    if let Ok(mut guard) = STATUS.lock() {
        *guard = None;
    }
}

#[cfg(test)]
pub(crate) fn test_lock() -> std::sync::MutexGuard<'static, ()> {
    static LOCK: Mutex<()> = Mutex::new(());
    LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cache_and_get_status() {
        let _guard = test_lock();
        cache_status(r#"[["map","Altis"],["players",5],["uptime",48.5]]"#);
        let result = get_status_sqf();
        assert!(result.is_some());
        let sqf = result.unwrap();
        assert!(sqf.contains("Altis"));
        assert!(sqf.contains("uptime"));
    }

    #[test]
    fn test_no_status_returns_none() {
        let _guard = test_lock();
        clear();
        assert!(get_status_sqf().is_none());
    }
}
