const test = require('node:test');
const assert = require('node:assert/strict');
const { refusedDisconnectStore } = require('./disconnect-store');

const UID = '76561198000000001';
const STORED = ` 12:00:01 [UKSF] (persistence) INFO: disconnect stored ${UID}`;
const REFUSED = ` 12:00:30 [UKSF] (persistence) INFO: play refused ${UID} [5,"7"] admitStop`;

test('one store from the admitted disconnect before the refusal passes', () => {
  assert.deepEqual(refusedDisconnectStore([STORED, REFUSED].join('\r\n'), UID), { ok: true, detail: 'stores at 10, refused at 84' });
});

test('a second store for the refused disconnect fails, as it would without the admittedUids gate', () => {
  const text = [STORED, REFUSED, ` 12:00:40 [UKSF] (persistence) INFO: disconnect stored ${UID}`].join('\r\n');
  assert.deepEqual(refusedDisconnectStore(text, UID), { ok: false, detail: 'stores at 10,171, refused at 84' });
});

test('no store from the admitted disconnect fails', () => {
  assert.deepEqual(refusedDisconnectStore(REFUSED, UID), { ok: false, detail: 'stores at none, refused at 10' });
});

test('a store only after the refusal fails', () => {
  assert.equal(refusedDisconnectStore([REFUSED, STORED].join('\n'), UID).ok, false);
});

test('a store for another UID with the same prefix does not count', () => {
  const text = [` 12:00:01 [UKSF] (persistence) INFO: disconnect stored ${UID}9`, REFUSED].join('\n');
  assert.equal(refusedDisconnectStore(text, UID).ok, false);
});

test('the staging admitted-false line alone does not pass', () => {
  const text = [`[LCSTAGE] disconnect ${UID} in-play true admitted true`, REFUSED, `[LCSTAGE] disconnect ${UID} in-play true admitted false`].join('\n');
  assert.equal(refusedDisconnectStore(text, UID).ok, false);
});
