const test = require('node:test');
const assert = require('node:assert/strict');
const { events, keyed } = require('./events');

test('events joins split parts and keyed parses each SQF value', () => {
  const text = [
    '12:00:00 [LC] rtA server 1.000 #part 0 2 |id1 [1,"a|',
    '12:00:00 [LC] rtA server 1.000 #part 1 2 |b"]|',
    '12:00:01 [LC] rtA server 2.000 id2 [2]',
    '12:00:02 [LC] rtB server 3.000 id3 [3]',
  ].join('\n');
  assert.deepEqual(events(text, 'rtA'), ['id1 [1,"ab"]', 'id2 [2]']);
  assert.deepEqual(keyed(events(text, 'rtA')), { id1: [1, 'ab'], id2: [2] });
});

test('events drops a part sequence that starts mid-way', () => {
  assert.deepEqual(events('[LC] rtA server 1.0 #part 1 2 |x|', 'rtA'), []);
});
