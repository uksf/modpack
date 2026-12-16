const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCost, workloadErrors } = require('./cost-compare');

const head = '[LCCOST] server server on1 normal 1 handler 20 10 world 0.1 1 reads 0.2 4 build 0.3 4 flush 0.4 4 whole 220 10 rows 10 fields 0 extension 0 bytes 0 calls 4 watched 3 drain 0 position 0 direction 0 velocity 0 weapon 0 aim 0 animation 0 stance 0 up 0 visited';
const fixtures = ['2:10', '2:11', '2:12'].map(id => `[LCOWNER] LOCAL ["${id}","B_Soldier_F",false]`);

test('visit ids split across lines join into one window', () => {
  const text = [...fixtures, `${head} 3`, '[LCCOSTVISIT] server server on1 1 2:10,2:11', '[LCCOSTVISIT] server server on1 1 2:12'].join('\n');
  assert.deepEqual(parseCost(text)[0].visited, ['2:10', '2:11', '2:12']);
  assert.deepEqual(workloadErrors(text), []);
});

test('a visit list shorter than its declared count is rejected', () => {
  const text = [...fixtures, `${head} 3`, '[LCCOSTVISIT] server server on1 1 2:10,2:11,2:12'.slice(0, 40)].join('\n');
  const errors = workloadErrors(text);
  assert.ok(errors.some(error => error.includes('visit list has 2 of 3 ids')), errors.join('; ') || 'truncated visit list accepted');
});

test('visit lines of another window are not counted', () => {
  const text = [...fixtures, `${head} 3`, '[LCCOSTVISIT] server server on2 3 2:10,2:11,2:12'].join('\n');
  const errors = workloadErrors(text);
  assert.ok(errors.some(error => error.includes('visit list has 0 of 3 ids')), errors.join('; ') || 'other window visits accepted');
});
