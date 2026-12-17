const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsFromLines } = require('./spool_lines');
const { pauseFailures, startedOffFailures } = require('./capture-off');

function producer(producerId, records) {
  const plain = records.map(record => `R\t${record}\n`).join('');
  return { producerId, rawRows: rowsFromLines(plain, plain.length).rows };
}

const paused = ['0\tunit', '42\tall\t0', '26\t3\t4\tuid\tname\tclient', '42\tall\t1', '12\tunit', '0\tunit', '42\tall\t0', '20'];

test('a pause with only recording rows, a claim and position after resume, and a second pause passes', () => {
  assert.deepEqual(pauseFailures([producer('1', paused)], ['1']), []);
});

test('a capture row while paused names the producer and kind', () => {
  assert.deepEqual(pauseFailures([producer('1', paused.toSpliced(2, 0, '1\tshot'))], ['1']), ['1: 1 rows while off, first kind 1']);
  assert.deepEqual(pauseFailures([producer('1', [...paused, '0\tunit'])], ['1']), ['1: 1 rows after the second off, first kind 0']);
});

test('a resume without a kind 12 claim fails', () => {
  assert.deepEqual(pauseFailures([producer('1', paused.filter(record => !record.startsWith('12')))], ['1']), ['1: no kind 12 claim after on']);
});

test('a producer without the pause rows fails', () => {
  assert.deepEqual(pauseFailures([producer('1', ['0\tunit', '12\tunit'])], ['1', '2']), ['1: expected all off then on, got off -1 on -1', '2: expected all off then on, got off -1 on -1']);
});

test('a mission started off passes with only recording rows and fails on any capture row or resume', () => {
  const started = ['26\t1\t2\t\t__SERVER__\tserver', '18\tAltis', '42\tall\t0', '20'];
  assert.deepEqual(startedOffFailures([producer('1', started)], ['1']), []);
  assert.deepEqual(startedOffFailures([producer('1', [...started, '12\tunit'])], ['1']), ['1: 1 capture rows, first kind 12']);
  assert.deepEqual(startedOffFailures([producer('1', [...started, '42\tall\t1'])], ['1']), ['1: all on row in a mission started off']);
  assert.deepEqual(startedOffFailures([producer('1', ['0\tunit'])], ['1']), ['1: no all off row', '1: 1 capture rows, first kind 0']);
});
