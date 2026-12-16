const { test } = require('node:test');
const assert = require('node:assert/strict');

test('comparison wait cancels sampling when the shared deadline fails', async () => {
  const { waitCompared } = require('./cost-wait');
  const clock = { t: 0 };
  const ready = (name, at) => ({ name, has: () => clock.t >= at });
  let stopped = false;
  await assert.rejects(
    waitCompared(
      [ready('server', 10), ready('hc-Jarvis', 20), { name: 'client', has: () => false }],
      40,
      async stop => {
        while (!stop.done) await Promise.resolve();
        stopped = true;
      },
      () => clock.t,
      async ms => { clock.t += ms; },
    ),
    /^Error: client did not finish the capture windows$/,
  );
  assert.equal(stopped, true, 'sampling was still running after the deadline');
  assert.equal(clock.t, 40);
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
