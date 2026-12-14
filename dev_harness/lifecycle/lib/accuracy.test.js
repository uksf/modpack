const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decimate, score } = require('./accuracy');

const frames = Array.from({ length: 101 }, (_, i) => ({ time: i * 10, position: [i * 10 / 6, 0, 0], velocity: [1000 / 6, 0, 0] }));

test('fixed-grid decimation keeps the actual frame timestamp', () => {
  const input = [0, 40, 90, 140, 200].map(time => ({ time }));
  assert.deepEqual(decimate(input, 10).map(row => row.time), [0, 90, 200]);
});

test('jet hold fails and velocity reconstruction is exact', () => {
  const result = Object.fromEntries(score(frames, decimate(frames, 10), 'jet', 10).map(row => [row.method, row]));
  assert.equal(result.hold.pass, false);
  assert.ok(result.hold.p95 > 2);
  for (const method of ['linear', 'hermite', 'extrapolate']) {
    assert.equal(result[method].pass, true);
    assert.ok(result[method].max < 1e-10);
    assert.equal(result[method].count, 90);
  }
});

test('does not score endpoints or claim success with no truth frames', () => {
  const rows = score([frames[0], frames[10]], [frames[0], frames[10]], 'jet', 10);
  assert.equal(rows[0].count, 0);
  assert.equal(rows[0].pass, null);
});
