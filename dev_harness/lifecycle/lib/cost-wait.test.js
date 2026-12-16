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

test('comparison wait on real logs names the missing client inside the budget and stops sampling', async t => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { Log } = require('./logs');
  const { waitCompared } = require('./cost-wait');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cost-wait-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const logs = ['server', 'hc-Jarvis', 'client'].map(name => {
    const file = path.join(dir, `${name}.rpt`);
    fs.writeFileSync(file, name === 'client' ? '12:00:00 start\n' : '12:00:00 [LCOWNER] END server server 5 truth\n');
    return new Log(name, () => file);
  });
  let stoppedAt = null;
  const started = Date.now();
  await assert.rejects(
    waitCompared(logs, 350, async stop => {
      while (!stop.done) await new Promise(resolve => setTimeout(resolve, 5));
      stoppedAt = Date.now() - started;
    }),
    /client did not finish the capture windows/,
  );
  const elapsed = Date.now() - started;
  assert.ok(elapsed <= 450, `rejected after ${elapsed}ms`);
  assert.ok(stoppedAt !== null && stoppedAt <= 450, `sampling stopped at ${stoppedAt}`);
});
