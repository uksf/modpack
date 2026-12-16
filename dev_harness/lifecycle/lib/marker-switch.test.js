const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsFromLines } = require('./spool_lines');
const { markerSwitchFailures } = require('./marker-switch');

const data = ['0\tunit', '21\tlcMarker_before', '99\tmarkers\t0', '0\tunit', '99\tmarkers\t1', '21\tlcMarker_after', '0\tunit'];
function producer(producerId, records) {
  const plain = records.map(record => `R\t${record}\n`).join('');
  return { producerId, rawRows: rowsFromLines(plain, plain.length).rows };
}
const server = producer('srv', data);
const client = producer('client', data.filter(record => !record.startsWith('21')));
const check = (...producers) => markerSwitchFailures(producers, ['srv', 'client'], 'srv', 99);

test('each producer keeps sampling while the server suspends and resumes marker capture', () => {
  assert.deepEqual(check(server, client), []);
  assert.deepEqual(check(server), ['client: expected markers off then on, got []']);
  assert.deepEqual(check(producer('srv', data.toSpliced(3, 1)), client), ['srv: no position during switch interval']);
  assert.deepEqual(check(producer('srv', data.toSpliced(5, 1)), client), ['srv: missing lcMarker_after']);
});

test('a new producer records the existing gap before its first sample and resumes with the others', () => {
  const late = records => markerSwitchFailures([server, producer('new', records)], ['srv', 'new'], 'srv', 99, 'new');
  const records = ['99\tmarkers\t0', '0\tunit', '99\tmarkers\t1', '0\tunit'];
  assert.deepEqual(late(records), []);
  assert.deepEqual(late(records.slice(1)), ['new: expected markers off then on, got ["1"]']);
  for (const kind of [0, 21, 22, 23]) {
    assert.deepEqual(late([`${kind}\tother`, ...records]), [`new: kind ${kind} before initial marker state`]);
  }
});

test('a missing, duplicate or reversed transition cannot borrow evidence from another producer', () => {
  for (const states of [[], [0], [1, 0], [0, 0, 1]]) {
    const other = producer('client', states.map(state => `99\tmarkers\t${state}`));
    assert.deepEqual(check(server, other), [`client: expected markers off then on, got ${JSON.stringify(states.map(String))}`]);
  }
});

test('any marker creation, update or deletion between transitions fails even in the same timestamp group', () => {
  for (const kind of [21, 22, 23]) {
    assert.deepEqual(check(producer('srv', data.toSpliced(4, 0, `${kind}\tother`)), client), [`srv: marker kind ${kind} while off`]);
  }
});
