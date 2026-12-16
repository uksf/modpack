const test = require('node:test');
const assert = require('node:assert/strict');
const { lateOpensSealed } = require('./joined-seals');

const RESTART_DRAIN = '[UKSF] (lifecycle) INFO: phase drain run restart 0 0';
const OPEN = '[UKSF] (telemetry) INFO: producer open 5 4';
const FROZEN_OPEN = '[UKSF] (telemetry) INFO: producer open 3 2';
const JOINED = '[UKSF] (lifecycle) INFO: producer joined 5 4';
const SHUTDOWN_DRAIN = '[UKSF] (lifecycle) INFO: phase drain run shutdown 45 30';
const COMMAND = '[UKSF] (lifecycle) INFO: command #shutdown 120.5';
const seal = (id, result) => `[UKSF] (lifecycle) INFO: seal ${id} ${result} ["run","${id}",3,"sha"]`;

const check = lines => {
  const text = lines.join('\n');
  return lateOpensSealed(text, text.lastIndexOf(SHUTDOWN_DRAIN), text.indexOf(COMMAND), text.indexOf(RESTART_DRAIN));
};

test('an open in the save gap with no producer joined line and no seal in the shutdown drain fails', () => {
  assert.deepEqual(check([RESTART_DRAIN, OPEN, SHUTDOWN_DRAIN, seal(1, 'done'), COMMAND]), { ok: false, detail: 'opened 4, departed before drain none, unsealed 4' });
});

test('no producer open in the save gap fails because the gap was not exercised', () => {
  assert.deepEqual(check([FROZEN_OPEN, RESTART_DRAIN, SHUTDOWN_DRAIN, seal(2, 'done'), COMMAND]), { ok: false, detail: 'no producer open between the restart drain and the shutdown drain' });
});

test('an open in the save gap that joins and is sealed done or departed by the shutdown drain passes', () => {
  assert.deepEqual(check([RESTART_DRAIN, OPEN, JOINED, SHUTDOWN_DRAIN, seal(4, 'done'), COMMAND]), { ok: true, detail: 'opened 4, departed before drain none, unsealed none' });
  assert.equal(check([RESTART_DRAIN, OPEN, JOINED, SHUTDOWN_DRAIN, seal(4, 'departed'), COMMAND]).ok, true);
});

test('an open in the save gap that departed before the shutdown drain passes without a seal in the window', () => {
  assert.deepEqual(check([RESTART_DRAIN, OPEN, JOINED, seal(4, 'departed'), SHUTDOWN_DRAIN, COMMAND]), { ok: true, detail: 'opened 4, departed before drain 4, unsealed none' });
});

test('a producer taken at freeze is not required to open again or seal in the window', () => {
  assert.deepEqual(check([FROZEN_OPEN, RESTART_DRAIN, OPEN, SHUTDOWN_DRAIN, seal(4, 'done'), COMMAND]), { ok: true, detail: 'opened 4, departed before drain none, unsealed none' });
});

test('a seal from the restart drain, after #shutdown, or failed does not count', () => {
  assert.equal(check([RESTART_DRAIN, OPEN, seal(4, 'sealed'), SHUTDOWN_DRAIN, COMMAND]).ok, false);
  assert.equal(check([RESTART_DRAIN, OPEN, SHUTDOWN_DRAIN, COMMAND, seal(4, 'done')]).ok, false);
  assert.equal(check([RESTART_DRAIN, OPEN, SHUTDOWN_DRAIN, seal(4, 'failed'), COMMAND]).ok, false);
});

test('an open after the shutdown drain line is not a gap open', () => {
  assert.equal(check([RESTART_DRAIN, SHUTDOWN_DRAIN, OPEN, seal(4, 'done'), COMMAND]).ok, false);
});

test('a missing restart drain, shutdown drain or command fails', () => {
  assert.deepEqual(check([OPEN, SHUTDOWN_DRAIN, seal(4, 'done'), COMMAND]), { ok: false, detail: 'restart drain at -1, shutdown drain at 43, command at 156' });
  assert.equal(check([RESTART_DRAIN, OPEN, COMMAND]).ok, false);
  assert.equal(check([RESTART_DRAIN, OPEN, SHUTDOWN_DRAIN, seal(4, 'done')]).ok, false);
});
