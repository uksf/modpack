const { test } = require('node:test');
const assert = require('node:assert/strict');

function readyLog(name, at, clock) {
  return {
    name,
    async waitFor(_pattern, timeoutMs) {
      const wait = Math.max(0, at - clock.t);
      if (wait > timeoutMs) {
        clock.t += timeoutMs;
        return null;
      }
      clock.t += wait;
      return [name];
    },
  };
}

function missingLog(name, clock) {
  return {
    name,
    async waitFor(_pattern, timeoutMs) {
      clock.t += timeoutMs;
      return null;
    },
  };
}

test('comparison wait cancels sampling when the shared deadline fails', async () => {
  const { waitCompared } = require('./cost-wait');
  if (typeof waitCompared !== 'function') assert.fail('comparison wait is not a shared cancellable deadline');
  const clock = { t: 0 };
  let stopped = false;
  await assert.rejects(
    waitCompared(
      [readyLog('server', 10, clock), readyLog('hc-Jarvis', 20, clock), missingLog('client', clock)],
      40,
      async stop => {
        while (!stop.done) await Promise.resolve();
        stopped = true;
      },
      () => clock.t,
    ),
    /client did not finish the capture windows/,
  );
  assert.equal(stopped, true, 'sampling was still running after the deadline');
  assert.ok(clock.t <= 40, `cleanup consumed ${clock.t}`);
});

test('sampler pause returns when the comparison deadline cancels it', async () => {
  const { pause } = require('./cost-wait');
  if (typeof pause !== 'function') assert.fail('sampler pause is not cancellable');
  const stop = { done: false };
  const started = Date.now();
  const pending = pause(5000, stop);
  stop.done = true;
  await pending;
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 200, `sampler pause ran ${elapsed}ms after cancel`);
});
