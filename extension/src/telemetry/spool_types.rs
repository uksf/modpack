use std::time::Duration;

pub const CLIENT_CAP: u64 = 500 * 1024 * 1024;
pub const HOST_CAP: u64 = 2 * 1024 * 1024 * 1024;

pub fn role_cap(role: &str) -> u64 {
    if role == "client" { CLIENT_CAP } else { HOST_CAP }
}

pub struct Limits {
    pub max_bytes: u64,
    pub max_age: Duration,
    pub block_age: Duration,
    pub sync_age: Duration,
    pub disk_cap: u64,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_bytes: 4 * 1024 * 1024,
            max_age: Duration::from_secs(60),
            block_age: Duration::from_millis(250),
            sync_age: Duration::from_secs(1),
            disk_cap: HOST_CAP,
        }
    }
}

impl Limits {
    pub fn for_role(role: &str) -> Self {
        Self {
            disk_cap: role_cap(role),
            max_age: if role == "client" { Duration::from_secs(10) } else { Duration::from_secs(60) },
            ..Self::default()
        }
    }
}

pub struct SealedSegment {
    pub seg_no: u32,
    pub sha256: String,
}

pub struct Done {
    pub last: Option<SealedSegment>,
    pub dropped: u64,
}
