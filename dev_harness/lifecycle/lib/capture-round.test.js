const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsFromLines } = require('./spool_lines');
const { refuelIntervalFailures, joinHoldFailures, joinResumeFailures } = require('./capture-round');

function producer(records) {
  const plain = records.map(record => `R\t${record}\n`).join('');
  return rowsFromLines(plain, plain.length).rows;
}

const interval = {
  name: 'pause-tank',
  sink: 'sink',
  area: 'all',
  pre: 4,
  post: 1,
  gap: 3,
  handlerBefore: 4,
  handlerAfter: -1,
  handlerPost: 9,
};

test('a refuel flushed before the off marker and resumed from a fresh baseline passes', () => {
  const rows = producer(['46\tsrc\tclass\tsink\t\t4', '42\tall\t0', '42\tall\t1', '46\tsrc\tclass\tsink\t\t1']);
  assert.deepEqual(refuelIntervalFailures(rows, interval), []);
});

test('a refuel row after the off marker is named', () => {
  const rows = producer(['42\tall\t0', '46\tsrc\tclass\tsink\t\t4', '42\tall\t1', '46\tsrc\tclass\tsink\t\t1']);
  assert.deepEqual(refuelIntervalFailures(rows, interval), ['pause-tank: no all off between the refuel rows']);
});

test('gap fuel in the post-on row is named', () => {
  const rows = producer(['46\tsrc\tclass\tsink\t\t4', '42\tlogistics\t0', '42\tlogistics\t1', '46\tsrc\tclass\tsink\t\t4']);
  assert.deepEqual(refuelIntervalFailures(rows, { ...interval, area: 'logistics', post: 1 }), [
    'pause-tank: post-on litres 4 not 1',
    'pause-tank: post-on litres 4 include the 3 gap',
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
