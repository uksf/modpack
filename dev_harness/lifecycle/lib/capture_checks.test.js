const { test } = require('node:test');
const assert = require('node:assert/strict');
const { joinShots, chronologicalSpan } = require('./capture_checks');

test('shot join requires the producer and a nonempty hit set', () => {
  assert.equal(joinShots([{ kind: 2, producerId: '1', fields: ['5', 'tgt'] }]).ok, false);
  assert.equal(joinShots([{ kind: 1, producerId: '1', fields: ['u', '5', 'w'] }]).ok, false);
  assert.equal(joinShots([
    { kind: 1, producerId: '1', fields: ['u', '5', 'w'] },
    { kind: 2, producerId: '2', fields: ['5', 'tgt'] },
  ]).ok, false);
  assert.equal(joinShots([
    { kind: 1, producerId: '1', fields: ['u', '5', 'w'] },
    { kind: 2, producerId: '1', fields: ['5', 'tgt'] },
    { kind: 3, producerId: '1', fields: ['5', 'wall'] },
  ]).ok, true);
});

test('size span uses the earliest and latest stamps', () => {
  assert.equal(chronologicalSpan([{ t: 200 }, { t: 50 }, { t: 80 }]), 150);
  assert.equal(chronologicalSpan([{ t: 10 }]), 0);
});
