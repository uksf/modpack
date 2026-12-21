const test = require('node:test');
const assert = require('node:assert/strict');
const { settleChecks } = require('./settle-check');

const SHOT = '[LCSETTLE] (capture) INFO: shot 1 7 Chemlight_green Chemlight_greenMuzzle';
const path32 = (seq, x) => ({ kind: 32, fields: [seq, x, 10, 5] });
const marker = (name, seq) => ({ kind: 8, fields: [name, seq] });
const verdicts = (text, producers) => settleChecks(text, producers).map(([, ok]) => ok);

test('a correlated throw that moves, rests and stays quiet passes every settle check', () => {
  const rows = [path32(7, 1), path32(7, 2), path32(7, 3), path32(7, 3.5), path32(7, 3.5004), marker('lcSettleRest', 7), path32(9, 1), marker('lcSettleQuiet', 7)];
  assert.deepEqual(verdicts(SHOT, [{ producerId: '1', rawRows: rows }]), [true, true, true]);
});

test('one unrelated kind 32 row does not pass for the reported shot', () => {
  const rows = [path32(9, 1), marker('lcSettleRest', 7), marker('lcSettleQuiet', 7)];
  assert.deepEqual(verdicts(SHOT, [{ producerId: '1', rawRows: rows }]), [true, false, true]);
});

test('the reported sequence from another producer does not count', () => {
  const rows = [path32(7, 1), path32(7, 2), path32(7, 3), path32(7, 4), marker('lcSettleRest', 7), marker('lcSettleQuiet', 7)];
  assert.deepEqual(verdicts(SHOT, [{ producerId: '2', rawRows: rows }]), [true, false, false]);
});

test('a path row after rest or a repeated position fails', () => {
  const later = [path32(7, 1), path32(7, 2), path32(7, 3), path32(7, 4), marker('lcSettleRest', 7), path32(7, 4.001), marker('lcSettleQuiet', 7)];
  assert.deepEqual(verdicts(SHOT, [{ producerId: '1', rawRows: later }]), [true, true, false]);
  const repeated = [path32(7, 1), path32(7, 2), path32(7, 2), path32(7, 3), path32(7, 4), marker('lcSettleRest', 7), marker('lcSettleQuiet', 7)];
  assert.deepEqual(verdicts(SHOT, [{ producerId: '1', rawRows: repeated }]), [true, false, true]);
});

test('a disappearance or timeout reported by the mission fails', () => {
  const text = `${SHOT}\n[LCSETTLE] (capture) INFO: fail projectile 7 disappeared before rest`;
  assert.deepEqual(verdicts(text, []), [false, false, false]);
  assert.deepEqual(settleChecks('[LCSETTLE] (capture) INFO: fail no throw from muzzle ', []).map(([, ok, detail]) => [ok, detail]), [[false, 'no throw from muzzle ']]);
});
