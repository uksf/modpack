const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fpsDrop, fpsWithinLimit, waitOwnerEnd } = require('./owner-run');

function readyLog(name, at, clock) {
  return { name, has: () => clock.t >= at };
}

function missingLog(name) {
  return { name, has: () => false };
}

function fakeClock() {
  const clock = { t: 0 };
  clock.now = () => clock.t;
  clock.pause = async ms => { clock.t += ms; };
  return clock;
}

test('smoke logs that finish after the shared deadline are all named', async () => {
  const clock = fakeClock();
  const logs = [readyLog('server', 40, clock), readyLog('hc-Jarvis', 60, clock), readyLog('client', 60, clock)];
  await assert.rejects(waitOwnerEnd(logs, 50, clock.now, clock.pause), /^Error: hc-Jarvis, client did not finish the capture windows$/);
  assert.equal(clock.t, 50);
});

test('full logs that finish after the shared deadline are all named', async () => {
  const clock = fakeClock();
  const logs = [readyLog('server', 40, clock), readyLog('hc-Jarvis', 60, clock), readyLog('hc-Ultron', 60, clock), readyLog('client', 60, clock)];
  await assert.rejects(waitOwnerEnd(logs, 50, clock.now, clock.pause), /^Error: hc-Jarvis, hc-Ultron, client did not finish the capture windows$/);
  assert.equal(clock.t, 50);
});

test('smoke missing last log exits on one deadline and names that log', async () => {
  const clock = fakeClock();
  const logs = [readyLog('server', 20, clock), readyLog('hc-Jarvis', 40, clock), missingLog('client')];
  await assert.rejects(waitOwnerEnd(logs, 80, clock.now, clock.pause), /^Error: client did not finish the capture windows$/);
  assert.equal(clock.t, 80);
});

test('full missing last log exits on one deadline and names that log', async () => {
  const clock = fakeClock();
  const logs = [readyLog('server', 10, clock), readyLog('hc-Jarvis', 20, clock), readyLog('hc-Ultron', 30, clock), missingLog('client')];
  await assert.rejects(waitOwnerEnd(logs, 80, clock.now, clock.pause), /^Error: client did not finish the capture windows$/);
  assert.equal(clock.t, 80);
});

test('capture FPS limit accepts at most ten percent and rejects missing measurements', () => {
  assert.equal(fpsDrop(100, 80), 0.2);
  assert.equal(fpsWithinLimit(100, 90), true);
  assert.equal(fpsWithinLimit(100, 89.9), false);
  assert.equal(fpsWithinLimit(0, 90), false);
  assert.equal(fpsWithinLimit(100, null), false);
});

const MARKER = '12:00:00 [LCOWNER] END server server 5 truth\n';

function realLogs(t, names) {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { Log } = require('./logs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-end-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return names.map(name => {
    const file = path.join(dir, `${name}.rpt`);
    fs.writeFileSync(file, '12:00:00 start\n');
    const log = new Log(name, () => file);
    log.finish = () => fs.appendFileSync(file, MARKER);
    return log;
  });
}

test('final marker inside the last poll interval is accepted on the shared deadline', async t => {
  const logs = realLogs(t, ['server', 'hc-Jarvis', 'client']);
  logs[0].finish();
  logs[1].finish();
  const timer = setTimeout(() => logs[2].finish(), 120);
  t.after(() => clearTimeout(timer));
  const started = Date.now();
  await waitOwnerEnd(logs, 350);
  const elapsed = Date.now() - started;
  assert.ok(elapsed <= 450, `accepted after ${elapsed}ms`);
});

test('missing client is named without sleeping past the shared budget', async t => {
  const logs = realLogs(t, ['server', 'hc-Jarvis', 'client']);
  logs[0].finish();
  logs[1].finish();
  const started = Date.now();
  await assert.rejects(waitOwnerEnd(logs, 350), /client did not finish the capture windows/);
  const elapsed = Date.now() - started;
  assert.ok(elapsed <= 450, `rejected after ${elapsed}ms`);
});
