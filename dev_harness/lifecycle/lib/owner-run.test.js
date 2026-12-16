const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fpsDrop, fpsWithinLimit, waitOwnerEnd } = require('./owner-run');

function allowanceLog(name, consume, clock) {
  return {
    name,
    async waitFor(_pattern, timeoutMs) {
      const used = Math.min(consume, timeoutMs);
      clock.t += used;
      return used >= consume ? [name] : null;
    },
  };
}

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

test('smoke logs that finish inside a private allowance miss the shared deadline', async () => {
  const clock = { t: 0 };
  const logs = [allowanceLog('server', 40, clock), allowanceLog('hc-Jarvis', 40, clock), allowanceLog('client', 40, clock)];
  await assert.rejects(waitOwnerEnd(logs, 50, () => clock.t), /hc-Jarvis did not finish the capture windows/);
  assert.ok(clock.t <= 50, `smoke wait consumed ${clock.t}`);
});

test('full logs that finish inside a private allowance miss the shared deadline', async () => {
  const clock = { t: 0 };
  const logs = [allowanceLog('server', 40, clock), allowanceLog('hc-Jarvis', 40, clock), allowanceLog('hc-Ultron', 40, clock), allowanceLog('client', 40, clock)];
  await assert.rejects(waitOwnerEnd(logs, 50, () => clock.t), /hc-Jarvis did not finish the capture windows/);
  assert.ok(clock.t <= 50, `full wait consumed ${clock.t}`);
});

test('smoke missing last log exits on one deadline and names that log', async () => {
  const clock = { t: 0 };
  const logs = [readyLog('server', 20, clock), readyLog('hc-Jarvis', 40, clock), missingLog('client', clock)];
  await assert.rejects(waitOwnerEnd(logs, 80, () => clock.t), /client did not finish the capture windows/);
  assert.ok(clock.t <= 80, `smoke cleanup consumed ${clock.t}`);
});

test('full missing last log exits on one deadline and names that log', async () => {
  const clock = { t: 0 };
  const logs = [readyLog('server', 10, clock), readyLog('hc-Jarvis', 20, clock), readyLog('hc-Ultron', 30, clock), missingLog('client', clock)];
  await assert.rejects(waitOwnerEnd(logs, 80, () => clock.t), /client did not finish the capture windows/);
  assert.ok(clock.t <= 80, `full cleanup consumed ${clock.t}`);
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
