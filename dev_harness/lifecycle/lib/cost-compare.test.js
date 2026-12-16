const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseCost, summariseWindows, counterErrors, median } = require('./cost-compare');

function line(name, mode, stage, handlerMs, handlerCalls, wholeMs, wholeN, rows, fields, extension, bytes, watched, calls = 0) {
  return `[LCCOST] server server ${name} ${mode} ${stage} handler ${handlerMs} ${handlerCalls} world 0.1 1 reads 0.2 1 build 0.3 1 flush 0.4 1 whole ${wholeMs} ${wholeN} rows ${rows} fields ${fields} extension ${extension} bytes ${bytes} calls ${calls} watched ${watched}`;
}

test('median of five samples is the middle value', () => {
  assert.equal(median([1, 9, 3, 4, 2]), 3);
});

test('matched windows keep bypass counts and report differing rows', () => {
  const summary = summariseWindows(parseCost([
    line('off1', 'off', 0, 0, 0, 200, 10, 0, 0, 0, 0, -1),
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254),
    line('off2', 'off', 2, 0, 0, 180, 10, 0, 0, 0, 0, 254),
    line('on2', 'constant', 3, 20, 10, 220, 10, 10, 40, 0, 0, 254),
    line('off3', 'off', 4, 0, 0, 190, 10, 0, 0, 0, 0, 254),
    line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254),
  ].join('\n')));
  assert.equal(summary.modes.normal.repeats, 1);
  assert.equal(summary.modes.normal.handlerMsPerFrame.median, 5);
  assert.equal(summary.modes.normal.wholeMinusOff.median, 10);
  assert.equal(summary.modes.constant.fieldsBypass[0], 40);
  assert.equal(summary.modes.constant.extensionBypass[0], 0);
  assert.equal(summary.modes.skip.extensionBypass[0], 7);
  assert.equal(summary.modes.skip.bytes[0], 900);
  assert.equal(summary.modes.normal.fieldsBypass[0], 0);
  assert.equal(summary.modes.normal.unmatched.length, 0);
  assert.deepEqual(summary.confounds, [
    'constant median rows 10 differ from normal median rows 100',
    'skip median rows 80 differ from normal median rows 100',
  ]);
});

test('rejects empty row, call, and bypass counters and accepts active ones', () => {
  const empty = parseCost([
    line('off1', 'off', 0, 0, 0, 200, 10, 0, 0, 0, 0, 254, 0),
    line('on1', 'normal', 1, 50, 10, 300, 10, 0, 0, 0, 0, 254, 0),
    line('on3', 'skip', 5, 40, 10, 250, 10, 0, 0, 0, 0, 254, 0),
  ].join('\n'));
  const errors = counterErrors(empty);
  assert.ok(errors.includes('server server on1 normal rows empty'), errors.join('; '));
  assert.ok(errors.includes('server server on1 normal extension calls empty'), errors.join('; '));
  assert.ok(errors.includes('server server on3 skip rows empty'), errors.join('; '));
  assert.ok(errors.includes('server server on3 skip extension bypass empty'), errors.join('; '));
  assert.ok(errors.includes('server server on3 skip formatted bytes empty'), errors.join('; '));
  const active = parseCost([
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12),
    line('on2', 'constant', 3, 20, 10, 220, 10, 10, 40, 0, 0, 254, 9),
    line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0),
  ].join('\n'));
  assert.deepEqual(counterErrors(active), []);
});

function missionLandVehicles(sqm) {
  return [...sqm.matchAll(/type="([^"]+)";/g)].map(match => match[1]).filter(type => type === 'B_MRAP_01_F' || type === 'B_LSV_01_unarmed_F');
}

test('cost-compare drops mission land vehicles before the server watch is taken', () => {
  const sqm = fs.readFileSync(path.join(__dirname, '..', 'mission', 'mission.sqm'), 'utf8');
  const placed = missionLandVehicles(sqm);
  assert.deepEqual(placed, ['B_MRAP_01_F', 'B_LSV_01_unarmed_F']);
  const source = fs.readFileSync(path.join(__dirname, '..', 'mission', 'ownercapture.sqf'), 'utf8');
  assert.equal(source.includes('B_LSV_01_unarmed_F'), false, 'workload spawn must not create the mission LSV');
  const drop = source.indexOf('[LCOWNER] DROP');
  const start = source.indexOf('missionNamespace setVariable ["lc_ownerStart"');
  assert.ok(drop > 0 && start > drop, `drop at ${drop} must precede owner start at ${start}`);
  assert.match(source, /lc_ownerCapture param \[10, false\]/);
  assert.match(source, /isKindOf "LandVehicle" && \{_objects find _x < 0\}/);
  assert.equal(25 * 10 + 2 * 2 + placed.length, 256);
});
