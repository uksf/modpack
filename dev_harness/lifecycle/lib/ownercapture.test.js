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
