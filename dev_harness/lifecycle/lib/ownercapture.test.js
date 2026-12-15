const { tempDir } = require('./tempdirs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { readMachine, samplesFor, report } = require('./ownercapture');

const day = Date.UTC(2026, 11, 14);
const stamp = ms => `[2026,12,14,${Math.floor(ms / 1000)},${ms % 1000}]`;

function machineLog(lines) {
  const dir = tempDir('owner-capture-test-');
  const file = path.join(dir, 'server.rpt');
  fs.writeFileSync(file, lines.map(line => `20:00:00 ${line}`).join('\n'));
  return { file, dir };
}

const row = (ms, id, x) => ({ kind: 0, id, stamp: day + ms, fields: [id, x, 0, 0, 0, 1, 0, 2, 0, 0, 'anim', 'STAND', 0, 0, 0, 0], pos: [x, 0, 0] });

test('maps segment rows to capture windows and compares them with frame truth', () => {
  const { file, dir } = machineLog([
    '[LCOWNER] CAPTURE server server run7 1',
    `[LCOWNER] WINDOW server server 0 10 ${stamp(1000)}`,
    `[LCOWNER] WINDOW server server 1 20 ${stamp(2000)}`,
    `[LCOWNER] WINDOW server server 2 30 ${stamp(3000)}`,
    `[LCOWNER] WINDOW server server 3 40 ${stamp(4000)}`,
    '[LCOWNER] RESUMED server server ok',
    '[LCOWNER] BEGIN server server 1 fps',
    '[LCOWNER] FPS ["on",50,40,1,20]',
    '[LCOWNER] END server server 1 fps',
    '[LCOWNER] BEGIN server server 2 truth',
    `[LCOWNER] TRUTH [${stamp(2500)},"infantry","2:5",["10.0000","0.0000","0.0000"],[2,0,0],[0,1,0],"anim",1,-1]`,
    `[LCOWNER] TRUTH [${stamp(2700)},"infantry","2:5",["10.4000","0.0000","0.0000"],[2,0,0],[0,1,0],"anim",1,-1]`,
    '[LCOWNER] END server server 2 truth',
  ]);
  try {
    const machine = readMachine(file);
    assert.deepEqual([machine.role, machine.runId, machine.producerId, machine.resumed], ['server', 'run7', '1', 'ok']);
    assert.equal(machine.complete.truth.actual, 2);
    const producer = { runId: 'run7', producerId: '1', rawRows: [row(1050, '2:5', 9), row(2510, '2:5', 10.03), row(3050, '2:5', 11), row(3500, '2:5', 12)] };
    const samples = samplesFor(machine, [producer]);
    assert.deepEqual(samples.map(s => s.stage), [0, 1, 2, 2]);
    assert.deepEqual(samples[1].velocity, [2, 0, 0]);
    const result = report(machine, samples);
    assert.deepEqual(result.onStages, [1]);
    assert.deepEqual(result.rowsPerOnWindow, [1]);
    assert.equal(result.offRows, 1);
    assert.equal(result.sameFrame.count, 1);
    assert.ok(Math.abs(result.sameFrame.max - 0.01) < 1e-9);
    assert.equal(samplesFor(machine, []), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('counts mounted crew recorded as kind 40 as captured units and reports owned objects never sampled', () => {
  const { file, dir } = machineLog([
    '[LCOWNER] CAPTURE hc Jarvis run7 2',
    '[LCOWNER] LOCAL ["2:5","B_MRAP_01_F",false]',
    '[LCOWNER] LOCAL ["2:6","B_Soldier_F",true]',
    '[LCOWNER] LOCAL ["2:7","B_Soldier_F",false]',
    `[LCOWNER] WINDOW hc Jarvis 0 10 ${stamp(1000)}`,
    `[LCOWNER] WINDOW hc Jarvis 1 20 ${stamp(2000)}`,
    `[LCOWNER] WINDOW hc Jarvis 2 30 ${stamp(3000)}`,
  ]);
  try {
    const machine = readMachine(file);
    const mounted = { kind: 40, id: '2:6', stamp: day + 2500, fields: ['2:6', 'driver_offroad01', 'STAND', 0] };
    const samples = samplesFor(machine, [{ runId: 'run7', producerId: '2', rawRows: [row(2100, '2:5', 10), mounted] }]);
    const result = report(machine, samples);
    assert.equal(result.units, 2);
    assert.deepEqual(result.missing, [['2:7', 'B_Soldier_F', false]]);
    assert.deepEqual(result.rowsPerOnWindow, [2]);
    assert.equal(result.sameFrame.count, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
