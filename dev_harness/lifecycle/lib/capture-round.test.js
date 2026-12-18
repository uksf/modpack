const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsFromLines } = require('./spool_lines');
const { refuelIntervalFailures, joinHoldFailures, joinResumeFailures } = require('./capture-round');

function producer(records) {
  const plain = records.map(record => `R\t${record}\n`).join('');
  return rowsFromLines(plain, plain.length).rows;
}

const interval = {
  name: 'pause-all',
  source: 'src',
  sourceClass: 'class',
  sink: 'sink',
  player: 'player',
  area: 'all',
  pre: 4,
  post: 1,
  gap: 3,
};

const refuel = (litres, player = 'player') => `46\tsrc\tclass\tsink\t${player}\t${litres}`;

test('ticks before an off marker and ticks after it pass', () => {
  const rows = producer([refuel(4), '42\tall\t0', '42\tall\t1', refuel(1)]);
  assert.deepEqual(refuelIntervalFailures(rows, interval), []);
});

test('a refuel row after the off marker is named', () => {
  const rows = producer(['42\tall\t0', refuel(4), '42\tall\t1', refuel(1)]);
  assert.deepEqual(refuelIntervalFailures(rows, interval), ['pause-all: no all off between the refuel rows']);
});

test('a wrong identity, a non-finite litre, a duplicate and a gap are named', () => {
  const wrong = producer([refuel(4, 'other'), '42\tall\t0', '42\tall\t1', refuel(1)]);
  assert.ok(refuelIntervalFailures(wrong, interval).some(text => text.includes('identity') && text.includes('other')));
  const nan = producer([refuel('nope'), '42\tall\t0', '42\tall\t1', refuel(1)]);
  assert.ok(refuelIntervalFailures(nan, interval).some(text => text.includes('not finite')));
  const duplicated = producer([refuel(2), refuel(2), '42\tall\t0', '42\tall\t1', refuel(1)]);
  assert.ok(refuelIntervalFailures(duplicated, interval).some(text => text.includes('duplicated')));
  const gap = producer([refuel(4), '42\tlogistics\t0', '42\tlogistics\t1', refuel(4)]);
  assert.deepEqual(refuelIntervalFailures(gap, { ...interval, area: 'logistics' }), [
    'pause-all: duplicated src|class|sink|player|4',
    'pause-all: post-on litres 4 not 1',
    'pause-all: post-on litres 4 include the 3 gap',
  ]);
});

test('a producer that stops while paused keeps the initial off before a later on', () => {
  const rows = producer(['42\tall\t0', '42\tmedical\t0', '42\tlogistics\t0', '42\tmedical\t1', '20']);
  assert.deepEqual(joinHoldFailures(rows), []);
  assert.deepEqual(joinHoldFailures(producer(['42\tall\t0', '42\tmedical\t1', '20'])), [
    'hold: medical ["1"] not ["0","1"]',
    'hold: logistics [] not ["0"]',
    'hold: medical off -1 on 1',
  ]);
});

test('resume does not repeat an off recorded at open', () => {
  const rows = producer([
    '42\tall\t0', '42\tmedical\t0', '42\tlogistics\t0', '42\tmedical\t1', '42\tlogistics\t1', '42\tall\t1', '12\tunit',
  ]);
  assert.deepEqual(joinResumeFailures(rows), []);
  assert.deepEqual(joinResumeFailures(producer(['42\tall\t0', '42\tall\t1', '42\tmedical\t0', '42\tlogistics\t0'])), [
    'resume: medical off 2 not before all on 1',
    'resume: medical on -1 not between off 2 and all on 1',
    'resume: logistics off 3 not before all on 1',
    'resume: logistics on -1 not between off 3 and all on 1',
  ]);
});
