const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decimate, scoreGroups, scorePath, distinctPositions } = require('./accuracy');

const frames = Array.from({ length: 101 }, (_, i) => ({ time: i * 10, position: [i * 10 / 6, 0, 0], velocity: [1000 / 6, 0, 0] }));

test('fixed-grid decimation keeps the actual frame timestamp', () => {
  const input = [0, 40, 90, 140, 200].map(time => ({ time }));
  assert.deepEqual(decimate(input, 10).map(row => row.time), [0, 90, 200]);
});

test('jet hold fails and velocity reconstruction is exact', () => {
  const result = Object.fromEntries(scoreGroups([{ frames, samples: decimate(frames, 10) }], 'jet', 10).map(row => [row.method, row]));
  assert.equal(result.hold.pass, false);
  assert.ok(result.hold.p95 > 2);
  for (const method of ['linear', 'hermite', 'extrapolate']) {
    assert.equal(result[method].pass, true);
    assert.ok(result[method].max < 1e-10);
    assert.equal(result[method].count, 90);
  }
});

test('does not score endpoints or claim success with no truth frames', () => {
  const rows = scoreGroups([{ frames: [frames[0], frames[10]], samples: [frames[0], frames[10]] }], 'jet', 10);
  assert.equal(rows[0].count, 0);
  assert.equal(rows[0].pass, null);
});

const staircase = Array.from({ length: 201 }, (_, i) => ({ time: i * 10, position: [Math.floor(i / 20) * 0.9, 0, 0], velocity: [4.5, 0, 0] }));

test('path error ignores the lag of a replay that stays on the real path', () => {
  const samples = decimate(staircase, 2.5);
  const lagged = scoreGroups([{ frames: staircase, samples }], 'infantry', 2.5).find(row => row.method === 'linear');
  const path = scorePath([{ frames: staircase, samples }], 'infantry');
  assert.ok(lagged.p95 > 0.25, String(lagged.p95));
  assert.equal(path.count, 195);
  assert.ok(path.max < 1e-9, String(path.max));
  assert.equal(path.pass, true);
});

test('path error measures a replay that leaves the real path', () => {
  const corner = Array.from({ length: 201 }, (_, i) => ({ time: i * 10, position: i <= 100 ? [i * 0.05, 0, 0] : [5, (i - 100) * 0.05, 0], velocity: [0, 0, 0] }));
  const path = scorePath([{ frames: corner, samples: [corner[0], corner[200]] }], 'infantry');
  assert.ok(Math.abs(path.max - 2.5) < 0.05, String(path.max));
  assert.equal(path.pass, false);
});

test('repeated positions are skipped so the replay interpolates between changes', () => {
  assert.deepEqual(distinctPositions(decimate(staircase, 10)).map(row => row.time), [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000]);
});
