use super::*;

pub(super) fn writer_main(rx: Receiver<Msg>, place: (PathBuf, identity::Slot), run_id: String, producer_id: String, role: String, shared: Arc<Shared>, ready: Sender<Result<(), String>>) {
    let (root, slot) = place;
    let mut session = match spool::Session::open(&root, &slot, &run_id, &producer_id, &role, spool::Limits::for_role(&role)) {
        Ok(session) => session,
        Err(error) => {
            shared.set_state("error");
            let _ = ready.send(Err(error.to_string()));
            return;
        }
    };
    session.mark_bound();
    upload::bind_owner(&root, &slot, &role);
    delivery::reset();
    shared.set_state("open");
    let _ = ready.send(Ok(()));
    let mut applied = 0_u64;
    loop {
        if shared.seal.load(Ordering::Relaxed) && rx.is_empty() {
            break;
        }
        match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(Msg::Batch { stamp, rows }) => {
                if let Err(error) = session.push(&stamp, &rows) {
                    log::error!("telemetry push failed: {error}");
                }
            }
            Ok(Msg::Rotate) => {
                if let Err(error) = session.cut() {
                    log::error!("telemetry rotate failed: {error}");
                }
            }
            Err(crossbeam_channel::RecvTimeoutError::Timeout) => {}
            Err(crossbeam_channel::RecvTimeoutError::Disconnected) => break,
        }
        if let Err(error) = session.poll(std::time::Instant::now()) {
            log::error!("telemetry poll failed: {error}");
            if !disk::is_inventory(&error) {
                shared.set_state("error");
                return;
            }
        }
        note_dropped(&shared, session.dropped(), &mut applied);
        publish(&session, &shared);
        if shared.seal.load(Ordering::Relaxed) && rx.is_empty() {
            break;
        }
    }
    match session.seal() {
        Ok(done) => {
            if done.segments > 0 {
                delivery::expect(&run_id, &producer_id, done.seg_no, &done.sha256);
            }
            note_dropped(&shared, done.dropped, &mut applied);
            *shared.sha.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = done.sha256;
            shared.rows.store(done.rows, Ordering::Relaxed);
            shared.bytes.store(done.bytes, Ordering::Relaxed);
            shared.segments.store(done.segments, Ordering::Relaxed);
            shared.set_state("sealed");
        }
        Err(error) => {
            log::error!("telemetry seal failed: {error}");
            shared.set_state("error");
        }
    }
}

pub(super) fn note_dropped(shared: &Shared, dropped: u64, applied: &mut u64) {
    if dropped > *applied {
        shared.dropped.fetch_add(dropped - *applied, Ordering::Relaxed);
        *applied = dropped;
    }
}
