use std::time::Duration;

use crossbeam_channel::Receiver;

use super::*;

pub(super) struct Start {
    pub root: PathBuf,
    pub slot: identity::Slot,
    pub run: String,
    pub producer: String,
    pub role: String,
    pub runtime_id: u64,
    pub lock: Option<lock::SlotLock>,
}

pub(super) fn writer_main(rx: Receiver<Msg>, start: Start, shared: Arc<Shared>) {
    let Start { root, slot, run, producer, role, runtime_id, lock } = start;
    let dir = identity::producer_dir(&root, &slot, &run, &producer);
    if let Some(lock) = lock {
        owner::adopt(identity::slot_dir(&root, &slot), lock);
    }
    let _active = owner::Active::hold(&dir);
    owner::stop_uploads();
    let opened = spool::Session::open(&root, &slot, &run, &producer, &role, spool::Limits::for_role(&role));
    owner::resume_uploads();
    let mut session = match opened {
        Ok(mut session) => {
            if let Some(lock) = session.take_lock() {
                owner::adopt(session.slot_dir().to_path_buf(), lock);
            }
            session
        }
        Err(error) => {
            log::error!("telemetry open failed for run {run} producer {producer}: {error}");
            shared.set_state(WriterState::Error);
            return;
        }
    };
    upload::bind_owner(&root, &slot, &role);
    delivery::bind_runtime(runtime_id, &run, &producer);
    shared.set_state(WriterState::Open);
    let mut applied = 0_u64;
    let mut seal_faults = 0_u8;
    loop {
        if shared.seal.load(Ordering::Relaxed) && rx.is_empty() && !session.has_deferred() && session.pending_rows() == 0 {
            break;
        }
        if session.has_deferred() {
            match session.poll(std::time::Instant::now()) {
                Ok(()) => {}
                Err(error) if disk::is_inventory(&error) => {
                    if abandon_seal(&shared, &mut session, &rx, &mut applied, &mut seal_faults, &format!("run {run} producer {producer} after {error}")) {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(50));
                    continue;
                }
                Err(error) => {
                    log::error!("telemetry poll failed for run {run} producer {producer}: {error}");
                    refuse(&shared, &mut session, &rx, &mut applied, &format!("run {run} producer {producer} after {error}"));
                    return;
                }
            }
            note_dropped(&shared, session.dropped(), &mut applied);
            publish(&session, &shared);
            if session.has_deferred() {
                continue;
            }
        }
        match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(Msg::Batch { stamp, rows }) => {
                if let Err(error) = session.push(&stamp, &rows) {
                    log::error!("telemetry push failed for run {run} producer {producer}: {error}");
                    if !disk::is_inventory(&error) {
                        if !session.has_deferred() {
                            session.add_dropped(frames::unprocessed(&rows));
                        }
                        refuse(&shared, &mut session, &rx, &mut applied, &format!("run {run} producer {producer} after {error}"));
                        return;
                    }
                }
            }
            Ok(Msg::Rotate) => {
                if let Err(error) = session.cut() {
                    log::error!("telemetry rotate failed for run {run} producer {producer}: {error}");
                    if disk::is_inventory(&error) {
                        if abandon_seal(&shared, &mut session, &rx, &mut applied, &mut seal_faults, &format!("run {run} producer {producer} after {error}")) {
                            return;
                        }
                    } else {
                        refuse(&shared, &mut session, &rx, &mut applied, &format!("run {run} producer {producer} after {error}"));
                        return;
                    }
                }
            }
            Err(crossbeam_channel::RecvTimeoutError::Timeout) => {}
            Err(crossbeam_channel::RecvTimeoutError::Disconnected) => break,
        }
        if let Err(error) = session.poll(std::time::Instant::now()) {
            log::error!("telemetry poll failed for run {run} producer {producer}: {error}");
            if disk::is_inventory(&error) {
                if abandon_seal(&shared, &mut session, &rx, &mut applied, &mut seal_faults, &format!("run {run} producer {producer} after {error}")) {
                    return;
                }
            } else {
                refuse(&shared, &mut session, &rx, &mut applied, &format!("run {run} producer {producer} after {error}"));
                return;
            }
        }
        note_dropped(&shared, session.dropped(), &mut applied);
        publish(&session, &shared);
        if shared.seal.load(Ordering::Relaxed) && rx.is_empty() && !session.has_deferred() && session.pending_rows() == 0 {
            break;
        }
    }
    match session.seal() {
        Ok(done) => {
            if done.segments > 0 {
                let id = delivery::SealId { run: run.clone(), producer: producer.clone(), seg_no: done.seg_no, sha: done.sha256.clone() };
                *shared.final_seal.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(id.clone());
                delivery::expect(runtime_id, id);
            }
            note_dropped(&shared, done.dropped, &mut applied);
            *shared.sha.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = done.sha256;
            shared.rows.store(done.rows, Ordering::Relaxed);
            shared.bytes.store(done.bytes, Ordering::Relaxed);
            shared.segments.store(done.segments, Ordering::Relaxed);
            shared.set_state(WriterState::Sealed);
        }
        Err(error) => {
            log::error!("telemetry seal failed for run {run} producer {producer}: {error}");
            shared.set_state(WriterState::Error);
        }
    }
}

fn abandon_seal(shared: &Shared, session: &mut spool::Session, rx: &Receiver<Msg>, applied: &mut u64, faults: &mut u8, writer: &str) -> bool {
    if !shared.seal.load(Ordering::Relaxed) {
        return false;
    }
    *faults += 1;
    if *faults <= 1 {
        return false;
    }
    refuse(shared, session, rx, applied, writer);
    true
}

fn refuse(shared: &Shared, session: &mut spool::Session, rx: &Receiver<Msg>, applied: &mut u64, writer: &str) {
    session.refuse_unwritten();
    while let Ok(msg) = rx.try_recv() {
        if let Msg::Batch { rows, .. } = msg {
            session.add_dropped(frames::unprocessed(&rows));
        }
    }
    note_dropped(shared, session.dropped(), applied);
    log::error!("telemetry writer refused further rows for {writer}");
    shared.set_state(WriterState::Error);
}

pub(super) fn note_dropped(shared: &Shared, dropped: u64, applied: &mut u64) {
    if dropped > *applied {
        shared.dropped.fetch_add(dropped - *applied, Ordering::Relaxed);
        *applied = dropped;
    }
}
