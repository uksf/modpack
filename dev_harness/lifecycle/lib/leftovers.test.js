const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tempDir } = require('./tempdirs');
const { runIdsFromText, removePlayerSpools, pruneServerLogs, unlinkTelemetryJunction } = require('./leftovers');

test('player spool cleanup deletes only the run id read from the RPT', () => {
  const root = tempDir('uksf-spool-');
  const runId = '11111111-1111-1111-1111-111111111111';
  const other = '22222222-2222-2222-2222-222222222222';
  fs.mkdirSync(path.join(root, runId, '3'), { recursive: true });
  fs.writeFileSync(path.join(root, runId, '3', 'upload.token'), 'token');
  fs.mkdirSync(path.join(root, other), { recursive: true });
  const removed = removePlayerSpools([`[LCTOKEN] stored ${runId} 3`], root);
  assert.deepEqual(removed, [path.join(root, runId)]);
  assert.equal(fs.existsSync(path.join(root, runId)), false);
  assert.equal(fs.existsSync(path.join(root, other)), true);
  assert.deepEqual(runIdsFromText('[CAPTURESPEC] run "not-a-run"'), []);
});

test('player spool cleanup recognizes the server mission session', () => {
  const root = tempDir('uksf-spool-');
  const runId = '4bd7ca45-6a0a-4baa-809f-8f768a019007';
  const other = '22222222-2222-2222-2222-222222222222';
  fs.mkdirSync(path.join(root, runId, '3'), { recursive: true });
  fs.mkdirSync(path.join(root, other), { recursive: true });
  const removed = removePlayerSpools([` 1:37:50 [UKSF] (api) INFO: Mission session: ${runId}`], root);
  assert.deepEqual(removed, [path.join(root, runId)]);
  assert.equal(fs.existsSync(path.join(root, runId)), false);
  assert.equal(fs.existsSync(path.join(root, other)), true);
});

test('server log prune removes only logs born during the run and unlinks the telemetry junction', () => {
  const server = tempDir('uksf-server-');
  const logs = path.join(server, 'logs');
  fs.mkdirSync(logs);
  const old = path.join(logs, 'uksf_old.log');
  const born = path.join(logs, 'uksf_run.log');
  const other = path.join(logs, 'other.log');
  fs.writeFileSync(old, 'old');
  fs.writeFileSync(born, 'run');
  fs.writeFileSync(other, 'other');
  const junction = path.join(server, 'uksf_telemetry');
  fs.symlinkSync(logs, junction, 'junction');
  assert.deepEqual(pruneServerLogs(server, Number.MAX_SAFE_INTEGER), []);
  assert.deepEqual(pruneServerLogs(server, 0).sort(), [old, born].sort());
  assert.equal(fs.existsSync(other), true);
  assert.equal(unlinkTelemetryJunction(server), true);
  assert.equal(fs.existsSync(junction), false);
  assert.equal(unlinkTelemetryJunction(server), false);
});
