use super::*;

pub(super) fn writer_main(rx: Receiver<Msg>, root: PathBuf, run_id: String, producer_id: String, role: String, shared: Arc<Shared>, ready: Sender<Result<(), String>>) {
    let mut session = match spool::Session::open(&root, &run_id, &producer_id, &role, spool::Limits::for_role(&role)) {
        Ok(session) => session,
        Err(error) => {
            shared.set_state("error");
            let _ = ready.send(Err(error.to_string()));
            return;
        }
    };
    shared.set_state("open");
    let _ = ready.send(Ok(()));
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
            shared.set_state("error");
            return;
        }
        publish(&session, &shared);
        if shared.seal.load(Ordering::Relaxed) && rx.is_empty() {
            break;
        }
    }
    let dropped = shared.dropped.load(Ordering::Relaxed);
    let max_arg = shared.max_arg.load(Ordering::Relaxed);
    match session.seal(dropped, max_arg) {
        Ok(manifest) => {
            *shared.sha.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = manifest.sha256;
            shared.rows.store(manifest.rows, Ordering::Relaxed);
            shared.bytes.store(manifest.bytes, Ordering::Relaxed);
            shared.segments.store(manifest.segments.len() as u64, Ordering::Relaxed);
            shared.set_state("sealed");
        }
        Err(error) => {
            log::error!("telemetry seal failed: {error}");
            shared.set_state("error");
        }
    }
}

