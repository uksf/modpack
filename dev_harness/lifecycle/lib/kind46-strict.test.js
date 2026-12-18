const test = require('node:test');
const assert = require('node:assert');
const { consumeKind46 } = require('./kind46');

const row = (...fields) => ({ kind: 46, fields });
const spec = { name: 'a', source: '2:1', sourceClass: 'T', sink: '2:2', player: '2:3', litres: 4, tolerance: 0.01 };

test('a kind 46 row with a sixth field is not consumed', () => {
  const failures = consumeKind46([row('2:1', 'T', '2:2', '2:3', 4, 'x')], [spec]);
  assert.ok(failures.some(text => text.includes('6 fields not 5')));
});

test('a negative kind 46 row is reported, not consumed', () => {
  const failures = consumeKind46([row('2:1', 'T', '2:2', '2:3', 4), row('2:1', 'T', '2:2', '2:3', -1)], [spec]);
  assert.deepStrictEqual(failures, ['extra kind 46 negative 2:1|T|2:2|2:3|-1']);
});
