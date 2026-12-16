const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { waitForProcesses, cleanupSteps } = require('./cleanup');

test('waits for launched process exit before cleanup', async () => {
  const child = spawn(process.execPath, ['-e', 'process.stdin.resume(); process.stdin.on("end", () => process.exit())'], { stdio: ['pipe', 'ignore', 'ignore'] });
  let exited = false;
  child.on('exit', () => { exited = true; });
  const waiting = waitForProcesses(() => exited ? [] : [{ pid: child.pid }], 5000);
  child.stdin.end();
  await waiting;
  assert.equal(exited, true);
});

test('reports a failed cleanup and continues with later steps', async () => {
  const events = [];
  const ok = await cleanupSteps([
    ['profile C:/run', () => { throw new Error('access denied'); }],
    ['server record', () => events.push('deleted server')],
    ['persistence record', () => events.push('deleted persistence')],
  ], message => events.push(message));
  assert.equal(ok, false);
  assert.deepEqual(events, ['cleanup failed profile C:/run: access denied', 'deleted server', 'deleted persistence']);
});

test('reports processes that did not exit by the deadline', async () => {
  await assert.rejects(waitForProcesses(() => [{ pid: 12345 }], 0), /processes still running: 12345/);
});
