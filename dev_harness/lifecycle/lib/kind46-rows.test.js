const test = require('node:test');
const assert = require('node:assert/strict');
const { consumeKind46 } = require('./kind46');
const { roundClientRefuelFailures } = require('./capture-round');

const row = (...fields) => ({ kind: 46, fields });
const spec = { name: 'transfer', source: 's', sourceClass: 'c', sink: 'k', player: 'p', litres: 4, tolerance: 1, mode: 'row' };

test('an extra +1 L row on a correct transfer is not absorbed by the tick tolerance', () => {
  const failures = consumeKind46([row('s', 'c', 'k', 'p', 4), row('s', 'c', 'k', 'p', 1)], [spec]);
  assert.deepEqual(failures, ['extra kind 46 duplicated s|c|k|p|1']);
});

test('an extra -1 L row on a correct transfer is named and not consumed', () => {
  const failures = consumeKind46([row('s', 'c', 'k', 'p', 4), row('s', 'c', 'k', 'p', -1)], [spec]);
  assert.deepEqual(failures, ['extra kind 46 negative s|c|k|p|-1']);
});

test('a kind 46 row on a round-scenario client spool is named', () => {
  const failures = roundClientRefuelFailures([
    { producerId: '1', rawRows: [row('s', 'c', 'k', 'p', 4)] },
    { producerId: '3', rawRows: [row('s', 'c', 'k', 'p', 1)] },
  ]);
  assert.deepEqual(failures, ['producer 3: kind 46 s|c|k|p|1']);
});
