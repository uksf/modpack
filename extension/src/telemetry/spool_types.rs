use std::time::Duration;

pub struct Limits {
    pub max_bytes: u64,
    pub max_age: Duration,
    pub block_age: Duration,
    pub sync_age: Duration,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_bytes: 4 * 1024 * 1024,
            max_age: Duration::from_secs(60),
            block_age: Duration::from_millis(250),
            sync_age: Duration::from_secs(1),
        }
    }
}

impl Limits {
    pub fn for_role(role: &str) -> Self {
        let mut limits = Self::default();
        if role == "client" {
            limits.max_age = Duration::from_secs(10);
        }
        limits
    }
}

#[derive(Clone)]
pub struct SegmentRecord {
    pub name: String,
    pub rows: u64,
    pub bytes: u64,
    pub sha256: String,
    pub recovered: bool,
    pub clock_offset_ms: i64,
    pub clock_rtt_ms: u32,
}

pub struct Manifest {
    pub rows: u64,
    pub bytes: u64,
    pub segments: Vec<SegmentRecord>,
    pub gaps: u64,
    pub sha256: String,
}

