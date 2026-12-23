use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::Mutex;

use super::delivery;
use crate::util::{lock, sqf_quote};

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub(super) enum WriterState {
    Idle = 0,
    Starting = 1,
    Open = 2,
    Sealing = 3,
    Sealed = 4,
    Error = 5,
}

impl WriterState {
    fn from_u8(value: u8) -> Self {
        match value {
            1 => Self::Starting,
            2 => Self::Open,
            3 => Self::Sealing,
            4 => Self::Sealed,
            5 => Self::Error,
            _ => Self::Idle,
        }
    }

    pub(super) fn as_str(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Starting => "starting",
            Self::Open => "open",
            Self::Sealing => "sealing",
            Self::Sealed => "sealed",
            Self::Error => "error",
        }
    }
}

pub(super) struct Shared {
    pub dropped: AtomicU64,
    pub seal: AtomicBool,
    state: AtomicU8,
    pub final_seal: Mutex<Option<delivery::SealId>>,
    pub token: Mutex<&'static str>,
}

impl Shared {
    pub(super) fn new() -> Self {
        Self {
            dropped: AtomicU64::new(0),
            seal: AtomicBool::new(false),
            state: AtomicU8::new(WriterState::Idle as u8),
            final_seal: Mutex::new(None),
            token: Mutex::new("none"),
        }
    }

    pub(super) fn set_state(&self, state: WriterState) {
        self.state.store(state as u8, Ordering::Release);
    }

    pub(super) fn state_code(&self) -> WriterState {
        WriterState::from_u8(self.state.load(Ordering::Acquire))
    }

    pub(super) fn state(&self) -> &'static str {
        self.state_code().as_str()
    }

    pub(super) fn status(&self) -> String {
        let final_seal = match lock(&self.final_seal).as_ref() {
            Some(id) => format!("[{},{},{},{}]", sqf_quote(&id.run), sqf_quote(&id.producer), id.seg_no, sqf_quote(&id.sha)),
            None => "[]".to_string(),
        };
        format!("[{},{final_seal},{}]", sqf_quote(self.state()), sqf_quote(*lock(&self.token)))
    }

    pub(super) fn request_seal(&self) -> Result<(), &'static str> {
        loop {
            let current = self.state_code();
            match current {
                WriterState::Open => {
                    if self.state.compare_exchange(current as u8, WriterState::Sealing as u8, Ordering::AcqRel, Ordering::Acquire).is_err() {
                        continue;
                    }
                    break;
                }
                WriterState::Starting => break,
                other => return Err(other.as_str()),
            }
        }
        self.seal.store(true, Ordering::Relaxed);
        Ok(())
    }
}
