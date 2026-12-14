const { test } = require('node:test');
const assert = require('node:assert/strict');
const { joinShots, chronologicalSpan, unexplainedOwnerSwitches } = require('./capture_checks');

test('an entity sampled by two producers needs a kind 12 handoff for each switch', () => {
  const sample = (t, id) => ({ kind: 0, t, id });
  const server = { producerId: '1', rawRows: [sample(0, 'a'), sample(100, 'a'), sample(300, 'b')] };
  const hc = { producerId: '2', rawRows: [{ kind: 12, t: 150, id: 'a' }, sample(200, 'a'), sample(250, 'b'), sample(400, 'b')] };
  assert.deepEqual(unexplainedOwnerSwitches([server, hc]), [{ id: 'b', switches: 2, handoffs: 0, producers: ['2', '1'] }]);
  assert.deepEqual(unexplainedOwnerSwitches([server]), []);
});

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

test('a zero sequence is not a joined shot', () => {
  assert.equal(joinShots([
    { kind: 1, producerId: '1', fields: ['u', '0', 'w'] },
    { kind: 2, producerId: '1', fields: ['0', 'tgt'] },
  ]).ok, false);
});

test('a missing sequence is not a joined shot', () => {
  assert.equal(joinShots([
    { kind: 1, producerId: '1', fields: ['u'] },
    { kind: 2, producerId: '1', fields: [] },
  ]).ok, false);
});

test('a missing producer is not a joined shot', () => {
  assert.equal(joinShots([
    { kind: 1, fields: ['u', '5', 'w'] },
    { kind: 2, fields: ['5', 'tgt'] },
  ]).ok, false);
});

test('an integer sequence matches the same positive integer', () => {
  assert.equal(joinShots([
    { kind: 1, producerId: '1', fields: ['u', '5', 'w'] },
    { kind: 2, producerId: '1', fields: ['5', 'tgt'] },
  ]).ok, true);
});
