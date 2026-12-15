const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fpsDrop, fpsWithinLimit } = require('./owner-run');

test('capture FPS limit accepts at most ten percent and rejects missing measurements', () => {
  assert.equal(fpsDrop(100, 80), 0.2);
  assert.equal(fpsWithinLimit(100, 90), true);
  assert.equal(fpsWithinLimit(100, 89.9), false);
  assert.equal(fpsWithinLimit(0, 90), false);
  assert.equal(fpsWithinLimit(100, null), false);
});
