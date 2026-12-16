const test = require('node:test');
const assert = require('node:assert/strict');
const { joinedProducersSealed } = require('./joined-seals');

const RESTART_DRAIN = '[UKSF] (lifecycle) INFO: phase drain run restart 0 0';
const JOINED = '[UKSF] (lifecycle) INFO: producer joined 5 4';
const SHUTDOWN_DRAIN = '[UKSF] (lifecycle) INFO: phase drain run shutdown 45 30';
const COMMAND = '[UKSF] (lifecycle) INFO: command #shutdown 120.5';
const seal = (id, result) => `[UKSF] (lifecycle) INFO: seal ${id} ${result} ["run","${id}",3,"sha"]`;

const check = lines => {
  const text = lines.join('\n');
  return joinedProducersSealed(text, text.lastIndexOf(SHUTDOWN_DRAIN), text.indexOf(COMMAND));
};

test('a producer that joined in the save gap and is sealed done by the shutdown drain passes', () => {
  assert.deepEqual(check([RESTART_DRAIN, JOINED, SHUTDOWN_DRAIN, seal(4, 'done'), COMMAND]), { ok: true, detail: 'joined 4, unsealed none' });
});

test('a departed result counts as sealed', () => {
  assert.equal(check([RESTART_DRAIN, JOINED, SHUTDOWN_DRAIN, seal(4, 'departed'), COMMAND]).ok, true);
});

test('a joined producer with no seal in the shutdown drain fails', () => {
  assert.deepEqual(check([RESTART_DRAIN, JOINED, SHUTDOWN_DRAIN, seal(1, 'done'), COMMAND]), { ok: false, detail: 'joined 4, unsealed 4' });
});

test('a seal only from the restart drain does not count', () => {
  assert.equal(check([RESTART_DRAIN, JOINED, seal(4, 'sealed'), SHUTDOWN_DRAIN, COMMAND]).ok, false);
});

test('a seal after #shutdown or a failed seal does not count', () => {
  assert.equal(check([RESTART_DRAIN, JOINED, SHUTDOWN_DRAIN, COMMAND, seal(4, 'done')]).ok, false);
  assert.equal(check([RESTART_DRAIN, JOINED, SHUTDOWN_DRAIN, seal(4, 'failed'), COMMAND]).ok, false);
});

test('no shutdown drain or no command fails', () => {
  assert.deepEqual(check([RESTART_DRAIN, JOINED, COMMAND]), { ok: false, detail: 'drain at -1, command at 98' });
  assert.equal(check([RESTART_DRAIN, SHUTDOWN_DRAIN, seal(4, 'done')]).ok, false);
});

test('no late join passes with nothing to seal', () => {
  assert.deepEqual(check([RESTART_DRAIN, SHUTDOWN_DRAIN, COMMAND]), { ok: true, detail: 'joined none, unsealed none' });
});
