const { AsyncLocalStorage } = require('node:async_hooks');
const controller = new AbortController();
const scope = new AsyncLocalStorage();

function signal() { return scope.getStore(); }
function runInterruptible(action) { return scope.run(controller.signal, action); }

function interrupt() {
  controller.abort(new Error('run interrupted'));
}

function interrupted() {
  return controller.signal.aborted;
}

function assertRunning(action) {
  if (interrupted()) throw new Error(`run interrupted; refusing to ${action}`);
}

module.exports = { interrupt, interrupted, assertRunning, signal, runInterruptible };
