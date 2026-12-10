const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { parse } = require('./ownercapture');

test('reads capture markers and measures rows across midnight', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-capture-test-'));
  const file = path.join(dir, 'hc.rpt');
  try {
    fs.writeFileSync(file, [
      '20:00:00 [LCOWNER] BEGIN hc HC2 3 on',
      '20:00:00 [LCOWNER] ROW [[23,59,59,900],"2:4",["1.00","2.00","3.00"],[0,1,0],[0,0,0],"idle","STAND"]',
      '20:00:00 [LCOWNER] ROW [[23,59,59,950],"2:4",["1.00","2.00","3.00"],[0,1,0],[0,0,0],"idle","STAND"]',
      '20:00:00 [LCOWNER] ROW [[0,0,0,0],"2:4",["1.00","2.00","3.00"],[0,1,0],[0,0,0],"idle","STAND"]',
      '20:00:00 [LCOWNER] END hc HC2 3 on',
      '20:00:00 [LCOWNER] BEGIN hc HC2 2 fps',
      '20:00:00 [LCOWNER] FPS ["on",40,30,100]',
      '20:00:00 [LCOWNER] FPS ["off",60,50,200]',
      '20:00:00 [LCOWNER] END hc HC2 2 fps',
    ].join('\n'));
    const [machine] = parse([file], 20, 0.15);
    assert.equal(machine.role, 'hc');
    assert.equal(machine.slot, 'HC2');
    assert.deepEqual(machine.units['2:4'], { rows: 3, rate: 20, target: 20, monotonic: true, maxGapMs: 50 });
    assert.deepEqual(machine.fps.on, { samples: 1, mean: 40, min: 30 });
    assert.deepEqual(machine.fps.off, { samples: 1, mean: 60, min: 50 });
    assert.deepEqual(machine.complete, { on: true, fps: true });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('summarizes heavy windows and handler cost', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-heavy-test-'));
  const file = path.join(dir, 'server.rpt');
  try {
    fs.writeFileSync(file, [
      '[LCOWNER] WINDOW server server 1 10',
      '[LCOWNER] WINDOW server server 2 10.2',
      '[LCOWNER] BEGIN server server 2 on',
      '[LCOWNER] ROW [[0,0,0,0],"2:1"]',
      '[LCOWNER] ROW [[0,0,0,50],"2:1"]',
      '[LCOWNER] END server server 2 on',
      '[LCOWNER] BEGIN server server 4 fps',
      '[LCOWNER] FPS ["off1",60,55,100]',
      '[LCOWNER] FPS ["on",40,35,200]',
      '[LCOWNER] FPS ["on",50,30,250]',
      '[LCOWNER] FPS ["off2",58,52,300]',
      '[LCOWNER] END server server 4 fps',
      '[LCOWNER] BEGIN server server 2 times',
      '[LCOWNER] TIME [0.2]',
      '[LCOWNER] TIME [0.5]',
      '[LCOWNER] END server server 2 times',
    ].join('\n'));
    const [machine] = parse([file], 20, 0.1);
    assert.ok(Math.abs(machine.measuredSeconds - 0.2) < 1e-10);
    assert.ok(Math.abs(machine.summary.rate - 10) < 1e-10);
    assert.equal(machine.summary.unitCount, 1);
    assert.equal(machine.summary.rows, 2);
    assert.equal(machine.summary.maxGapMs, 50);
    assert.equal(machine.summary.monotonic, true);
    assert.deepEqual(machine.fps.on, { samples: 2, mean: 45, min: 30, p5: 40 });
    assert.deepEqual(machine.fps.off1, { samples: 1, mean: 60, min: 55, p5: 60 });
    assert.deepEqual(machine.fps.off2, { samples: 1, mean: 58, min: 52, p5: 58 });
    assert.deepEqual(machine.handlerMs, { samples: 2, mean: 0.35, p99: 0.5, max: 0.5 });
    assert.equal(machine.complete.times, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('pools alternating windows without counting off time as a capture gap', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-pairs-test-'));
  const file = path.join(dir, 'server.rpt');
  try {
    const row = (ms, stage) => `[[0,0,0,${ms}],"2:1",[],[],[],"","",false,${ms},${stage}]`;
    fs.writeFileSync(file, [
      ...[0, 1, 2, 3, 4].map(n => `[LCOWNER] WINDOW server server ${n} ${n}`),
      '[LCOWNER] BEGIN server server 4 on',
      ...[row(0, 1), row(50, 1), row(200, 3), row(250, 3)].map(value => `[LCOWNER] ROW ${value}`),
      '[LCOWNER] END server server 4 on',
      '[LCOWNER] BEGIN server server 4 fps',
      ...[['off1', 60], ['on1', 50], ['off2', 70], ['on2', 55]].map(([name, value]) => `[LCOWNER] FPS ["${name}",${value},${value},1]`),
      '[LCOWNER] END server server 4 fps',
      '[LCOWNER] BEGIN server server 2 times',
      '[LCOWNER] TIME [0.1,2,1,3,1]', '[LCOWNER] TIME [0.3,4,0,2,3]',
      '[LCOWNER] END server server 2 times',
    ].join('\n'));
    const [machine] = parse([file], 20, 1);
    assert.equal(machine.measuredSeconds, 2);
    assert.equal(machine.units['2:1'].maxGapMs, 50);
    assert.deepEqual(machine.pooled.on, { samples: 2, mean: 52.5, p5: 50, min: 50 });
    assert.deepEqual(machine.pooled.off, { samples: 2, mean: 65, p5: 60, min: 60 });
    assert.deepEqual(machine.paired, { mean: -12.5, min: -15, max: -10, count: 2 });
    assert.deepEqual(machine.scheduler, { unitsPerFrame: 3, late: 1, skipped: 5 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('reports frame counts, deferred reads and benchmark cost without treating frame numbers as milliseconds', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-bench-test-'));
  const file = path.join(dir, 'server.rpt');
  try {
    fs.writeFileSync(file, [
      '[LCOWNER] BENCH server server 100 2',
      '[LCOWNER] BEGIN server server 2 times',
      '[LCOWNER] TIME [1000,30,2,3,1]',
      '[LCOWNER] TIME [1001,40,1,4,1]',
      '[LCOWNER] END server server 2 times',
    ].join('\n'));
    const [machine] = parse([file], 20, 30);
    assert.deepEqual(machine.benchmark, { units: 100, iterations: 2000, elapsedSeconds: 2, microsecondsPerUnit: 10 });
    assert.deepEqual(machine.scheduler, { unitsPerFrame: 35, late: 3, deferred: 7 });
    assert.equal(machine.handlerMs, null);
    assert.equal(machine.complete.times, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('detects duplicate timestamps and incomplete dumps', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-capture-test-'));
  const file = path.join(dir, 'server.rpt');
  try {
    fs.writeFileSync(file, '[LCOWNER] BEGIN server server 3 on\n[LCOWNER] ROW [[1,0],"1:1"]\n[LCOWNER] ROW [[1,0],"1:1"]\n[LCOWNER] END server server 3 on\n');
    const [machine] = parse([file], 20, 1);
    assert.equal(machine.units['1:1'].monotonic, false);
    assert.equal(machine.complete.on, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
