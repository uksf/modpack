const test = require('node:test');
const assert = require('node:assert/strict');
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

function accepted(summary, mode, repeats) {
  const side = summary.modes[mode];
  return side.repeats === repeats && side.unmatched.length === 0 && (summary.scheduleErrors || []).length === 0;
}

function validLines() {
  return [
    line('off1', 'off', 0, 0, 0, 200, 10, 0, 0, 0, 0, -1),
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12),
    line('off2', 'off', 2, 0, 0, 180, 10, 0, 0, 0, 0, 254),
    line('on2', 'constant', 3, 20, 10, 220, 10, 10, 40, 0, 0, 254, 9),
    line('off3', 'off', 4, 0, 0, 190, 10, 0, 0, 0, 0, 254),
    line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0),
  ].join('\n');
}

test('empty off baseline is not a matched pair', () => {
  const summary = summariseWindows(parseCost([
    line('off1', 'off', 0, 0, 0, 0, 0, 0, 0, 0, 0, -1),
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12),
    line('off2', 'off', 2, 0, 0, 180, 10, 0, 0, 0, 0, 254),
    line('on2', 'constant', 3, 20, 10, 220, 10, 10, 40, 0, 0, 254, 9),
    line('off3', 'off', 4, 0, 0, 190, 10, 0, 0, 0, 0, 254),
    line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0),
  ].join('\n')), 1);
  assert.equal(accepted(summary, 'normal', 1), false, 'empty baseline accepted');
  assert.ok((summary.scheduleErrors || []).some(error => error.includes('off1') && error.includes('whole')), (summary.scheduleErrors || []).join('; ') || 'empty baseline accepted');
});

test('wrong off stage is not a matched pair', () => {
  const summary = summariseWindows(parseCost([
    line('off1', 'off', 14, 0, 0, 200, 10, 0, 0, 0, 0, -1),
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12),
    line('off2', 'off', 2, 0, 0, 180, 10, 0, 0, 0, 0, 254),
    line('on2', 'constant', 3, 20, 10, 220, 10, 10, 40, 0, 0, 254, 9),
    line('off3', 'off', 4, 0, 0, 190, 10, 0, 0, 0, 0, 254),
    line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0),
  ].join('\n')), 1);
  assert.equal(accepted(summary, 'normal', 1), false, 'wrong stage accepted');
  assert.ok((summary.scheduleErrors || []).some(error => error.includes('off1') && error.includes('stage')), (summary.scheduleErrors || []).join('; ') || 'wrong stage accepted');
});

test('active row named off1 does not pair with itself', () => {
  const summary = summariseWindows(parseCost(line('off1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12)), 1);
  assert.equal(accepted(summary, 'normal', 1), false, 'active off1 paired with itself');
  assert.ok((summary.scheduleErrors || []).some(error => error.includes('off1')), (summary.scheduleErrors || []).join('; ') || 'self-match had no schedule error');
});

test('duplicate on1 does not substitute for a missing index', () => {
  const rows = [
    line('off1', 'off', 0, 0, 0, 200, 10, 0, 0, 0, 0, 254),
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12),
    line('on1', 'normal', 1, 50, 10, 300, 10, 100, 0, 0, 0, 254, 12),
    line('off2', 'off', 2, 0, 0, 180, 10, 0, 0, 0, 0, 254),
    line('on2', 'constant', 3, 20, 10, 220, 10, 10, 40, 0, 0, 254, 9),
    line('off3', 'off', 4, 0, 0, 190, 10, 0, 0, 0, 0, 254),
    line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0),
    line('off4', 'off', 6, 0, 0, 200, 10, 0, 0, 0, 0, 254),
    line('off5', 'off', 8, 0, 0, 180, 10, 0, 0, 0, 0, 254),
    line('on5', 'constant', 9, 20, 10, 220, 10, 10, 40, 0, 0, 254, 9),
    line('off6', 'off', 10, 0, 0, 190, 10, 0, 0, 0, 0, 254),
    line('on6', 'skip', 11, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0),
  ];
  const summary = summariseWindows(parseCost(rows.join('\n')), 2);
  assert.equal(accepted(summary, 'normal', 2), false, 'duplicate on1 substituted for a missing index');
  const errors = (summary.scheduleErrors || []).join('; ');
  assert.ok(errors.includes('on1') && errors.includes('on4'), errors || 'duplicate substituted for a missing index');
});

test('valid schedule reports handler and whole-minus-off without the bogus subtraction', () => {
  const summary = summariseWindows(parseCost(validLines()), 1);
  assert.deepEqual(summary.scheduleErrors, []);
  assert.equal(summary.modes.normal.handlerMsPerFrame.median, 5);
  assert.equal(summary.modes.normal.wholeMinusOff.median, 10);
  assert.equal(Object.hasOwn(summary.modes.normal, 'handlerMinusOffWhole'), false);
});

test('missing flush timing is not measured work', () => {
  const text = '[LCCOST] server server on1 normal 1 handler 50 10 world 0.1 1 reads 0.2 1 build 0.3 1 flush 0 0 whole 300 10 rows 100 fields 0 extension 0 bytes 0 calls 12 watched 254';
  const errors = counterErrors(parseCost(text));
  assert.ok(errors.some(error => error.includes('flush')), errors.join('; ') || 'flush 0 0 accepted');
});

function visitIds(visited) {
  return visited === '-' ? [] : visited.split(',');
}

function costLine({ name, mode, stage, calls = 0, extension = 0, bytes = 0, fields = 0, rows = 10, drain = 0, position = 0, direction = 0, velocity = 0, weapon = 0, aim = 0, animation = 0, stance = 0, up = 0, visited = '-', watched = 1, handlerCalls = 10, flushCalls = 4, readsCalls = 1, buildCalls = 1 }) {
  return `[LCCOST] server server ${name} ${mode} ${stage} handler 20 ${handlerCalls} world 0.1 1 reads 0.2 ${readsCalls} build 0.3 ${buildCalls} flush 0.4 ${flushCalls} whole 220 10 rows ${rows} fields ${fields} extension ${extension} bytes ${bytes} calls ${calls} watched ${watched} drain ${drain} position ${position} direction ${direction} velocity ${velocity} weapon ${weapon} aim ${aim} animation ${animation} stance ${stance} up ${up} visited ${visitIds(visited).length}${visitIds(visited).length ? `\n[LCCOSTVISIT] server server ${name} ${stage} ${visited}` : ''}`;
}

test('partial constant-field bypass is not a full pose bypass', () => {
  const errors = counterErrors(parseCost(costLine({
    name: 'on2', mode: 'constant', stage: 3, calls: 9, fields: 10,
    position: 10, direction: 0, velocity: 10, weapon: 10, aim: 10, animation: 10, stance: 10, up: 10,
  })));
  assert.ok(errors.some(error => error.includes('direction') && error.includes('bypass')), errors.join('; ') || 'partial constant-field bypass accepted');
});

test('men-only constant window bypasses every man read and no vehicle up read', () => {
  const errors = counterErrors(parseCost(costLine({
    name: 'on2', mode: 'constant', stage: 3, calls: 3, fields: 16,
    position: 16, direction: 16, velocity: 16, weapon: 16, aim: 16, animation: 16, stance: 16, up: 0,
  })));
  assert.deepEqual(errors, []);
});

test('constant window whose man and vehicle reads miss a pose is partial', () => {
  const errors = counterErrors(parseCost(costLine({
    name: 'on2', mode: 'constant', stage: 3, calls: 3, fields: 16,
    position: 16, direction: 16, velocity: 16, weapon: 10, aim: 10, animation: 10, stance: 10, up: 4,
  })));
  assert.ok(errors.some(error => error.includes('man and vehicle')), errors.join('; ') || 'missed pose accepted');
});

function workload(text) {
  const check = require('./cost-compare').workloadErrors;
  return check ? check(text) : [];
}

test('watched count does not cover an unsampled fixture', () => {
  const text = [
    '[LCOWNER] LOCAL ["2:10","B_Soldier_F",false]',
    costLine({ name: 'on1', mode: 'normal', stage: 1, calls: 4, visited: '-', watched: 1 }),
  ].join('\n');
  const errors = workload(text);
  assert.ok(errors.some(error => error.includes('2:10') && error.includes('unsampled')), errors.join('; ') || 'watched count accepted as coverage');
});

test('same-count substitution is not the local fixture set', () => {
  const text = [
    '[LCOWNER] LOCAL ["2:10","B_Soldier_F",false]',
    costLine({ name: 'on1', mode: 'normal', stage: 1, calls: 4, visited: '2:99', watched: 1 }),
  ].join('\n');
  const errors = workload(text);
  assert.ok(errors.some(error => error.includes('2:10') && error.includes('unsampled')), errors.join('; ') || 'substitution accepted');
  assert.ok(errors.some(error => error.includes('2:99') && error.includes('not a local fixture')), errors.join('; ') || 'substitution accepted');
});

test('locality change is not the spawned fixture set', () => {
  const text = [
    '[LCOWNER] LOCAL ["2:10","B_Soldier_F",false]',
    costLine({ name: 'on1', mode: 'normal', stage: 1, calls: 4, visited: '2:11', watched: 1 }),
  ].join('\n');
  const errors = workload(text);
  assert.ok(errors.some(error => error.includes('2:10') && error.includes('unsampled')), errors.join('; ') || 'locality change accepted');
  assert.ok(errors.some(error => error.includes('2:11') && error.includes('not a local fixture')), errors.join('; ') || 'locality change accepted');
});

test('skip pending tail keeps periodic calls at zero and records the drain', () => {
  const windows = parseCost(costLine({ name: 'on3', mode: 'skip', stage: 5, calls: 0, extension: 3, bytes: 100, drain: 1, visited: '2:10' }));
  assert.equal(windows[0] && windows[0].calls, 0);
  assert.equal(windows[0] && windows[0].drain, 1, 'pending tail drain was not recorded');
  assert.deepEqual(counterErrors(windows), []);
});

test('skip empty tail records drain zero beside periodic calls zero', () => {
  const windows = parseCost(costLine({ name: 'on3', mode: 'skip', stage: 5, calls: 0, extension: 3, bytes: 100, drain: 0, visited: '2:10' }));
  assert.equal(windows[0] && windows[0].calls, 0);
  assert.equal(windows[0] && windows[0].drain, 0, 'empty tail drain was not recorded');
  assert.deepEqual(counterErrors(windows), []);
});

test('skip calls 0 without a drain count is not a complete bypass', () => {
  const errors = counterErrors(parseCost(line('on3', 'skip', 5, 40, 10, 250, 10, 80, 0, 7, 900, 254, 0)));
  assert.ok(errors.some(error => error.includes('drain')), errors.join('; ') || 'calls 0 accepted as a full extension skip');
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
    costLine({ name: 'on1', mode: 'normal', stage: 1, calls: 12, visited: '2:10' }),
    costLine({ name: 'on2', mode: 'constant', stage: 3, calls: 9, fields: 40, position: 10, direction: 10, velocity: 10, weapon: 6, aim: 6, animation: 6, stance: 6, up: 4, visited: '2:10' }),
    costLine({ name: 'on3', mode: 'skip', stage: 5, calls: 0, extension: 7, bytes: 900, drain: 0, visited: '2:10' }),
  ].join('\n'));
  assert.deepEqual(counterErrors(active), []);
});

test('on window with zero pose reads or builds is rejected when fixtures are expected', () => {
  const windows = parseCost([
    costLine({ name: 'on1', mode: 'normal', stage: 1, calls: 12, visited: '2:10', readsCalls: 0 }),
    costLine({ name: 'on2', mode: 'constant', stage: 3, calls: 9, fields: 16, position: 16, direction: 16, velocity: 16, weapon: 16, aim: 16, animation: 16, stance: 16, visited: '2:10', buildCalls: 0 }),
    costLine({ name: 'on3', mode: 'skip', stage: 5, calls: 0, extension: 7, bytes: 900, drain: 0, visited: '2:10', readsCalls: 0, buildCalls: 0 }),
  ].join('\n'));
  assert.deepEqual(counterErrors(windows, 1), [
    'server server on1 normal reads calls 0 with 1 local fixtures',
    'server server on2 constant build calls 0 with 1 local fixtures',
    'server server on3 skip reads calls 0 with 1 local fixtures',
    'server server on3 skip build calls 0 with 1 local fixtures',
  ]);
});

test('summarised file counts its expected local fixtures for the counter check', t => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { summariseFile } = require('./cost-compare');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cost-fixtures-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'server.rpt');
  fs.writeFileSync(file, ['[LCOWNER] LOCAL ["2:10","B_Soldier_F",false]', '[LCOWNER] LOCAL ["2:11","B_MRAP_01_F",false]', costLine({ name: 'on1', mode: 'normal', stage: 1, calls: 12, visited: '2:10,2:11' })].join('\n'));
  assert.equal(summariseFile(file).fixtures, 2);
});
