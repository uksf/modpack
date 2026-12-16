const controller = new AbortController();

function interrupt() {
  controller.abort(new Error('run interrupted'));
}

function interrupted() {
  return controller.signal.aborted;
}

function assertRunning(action) {
  if (interrupted()) throw new Error(`run interrupted; refusing to ${action}`);
}

function untilInterrupted(promise) {
  const cancelled = new Promise((_, reject) => {
    if (interrupted()) reject(controller.signal.reason);
    else controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
  });
  return Promise.race([promise, cancelled]);
}

module.exports = { interrupt, interrupted, assertRunning, untilInterrupted };
