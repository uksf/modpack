const test = require('node:test');
const assert = require('node:assert/strict');
const { phasesFrom, medicalFailures, casesFrom, caseFailures } = require('./medical-rows');

const line = (name, offset) => ` 1:00:00 [LCMED] (capture) INFO: phase ${name} ["2:${offset + 1}","2:${offset + 2}","2:${offset + 3}","B_Truck_01_fuel_F","2:${offset + 4}",12.3456,true,true]`;
const phases = phasesFrom([line('before', 0), 'noise', line('during', 10), line('after', 20)]);
const row = (kind, ...fields) => ({ kind, fields: fields.map(String) });
function rowsFor(offset) {
  const [medic, patient, truck, car] = [1, 2, 3, 4].map(n => `2:${offset + n}`);
  return [
    row(44, medic, patient, 'leftarm', 'BasicBandage', 'ACE_fieldDressing', 1),
    row(44, medic, patient, 'leftleg', 'Splint', 'ACE_splint', 0),
    row(7, patient, 1),
    row(8, patient, 1),
    row(44, medic, patient, 'body', 'CPR', '', 1),
    row(45, medic, patient, 1),
    row(8, patient, 0),
    row(7, patient, 1),
    row(46, truck, 'B_Truck_01_fuel_F', car, medic, 12.35),
  ];
}
const rows = [...rowsFor(0), row(0, '2:11'), ...rowsFor(20)];

test('reads each phase line into its ids, expected litres and setup flags', () => {
  assert.deepEqual(phases.during, { medic: '2:11', patient: '2:12', truck: '2:13', truckClass: 'B_Truck_01_fuel_F', car: '2:14', litres: 12.3456, arrested: true, revived: true });
});

test('treatment, CPR, arrest and refuel rows in both enabled phases and none while off pass', () => {
  assert.deepEqual(medicalFailures(rows, phases), []);
});

test('the base branch, with no treatment, CPR or refuel rows, fails each enabled phase', () => {
  const base = rows.filter(entry => ![44, 45, 46].includes(entry.kind));
  const failures = medicalFailures(base, phases);
  assert.equal(failures.filter(text => text.startsWith('before: ')).length, 5);
  assert.ok(failures.includes('before: CPR results [] not ["2:1|2:2|1"]'));
  assert.ok(failures.includes('after: refuel litres undefined not 12.3456'));
});

test('a row for a phase unit while the areas are off fails', () => {
  assert.deepEqual(medicalFailures([...rows, row(46, '2:13', 'B_Truck_01_fuel_F', '2:14', '2:11', 3)], phases), ['during: kind 46 written while off: 2:13|B_Truck_01_fuel_F|2:14|2:11|3']);
});

test('a during-phase row after the area comes back on is not a leak, and one between the markers is', () => {
  const wake = row(7, '2:12', 0);
  const refuel = row(46, '2:13', 'B_Truck_01_fuel_F', '2:14', '2:11', 3);
  const after = medicalFailures([
    ...rows,
    row(42, 'medical', 0), row(42, 'logistics', 0),
    row(42, 'medical', 1), row(42, 'logistics', 1),
    wake, refuel,
  ], phases);
  assert.deepEqual(after.filter(text => text.startsWith('during:')), []);
  const between = medicalFailures([
    ...rows,
    row(42, 'medical', 0), wake, row(42, 'medical', 1),
    row(42, 'logistics', 0), refuel, row(42, 'logistics', 1),
  ], phases);
  assert.deepEqual(between.filter(text => text.startsWith('during:')), [
    'during: kind 7 written while off: 2:12|0',
  ]);
  const refuelOnly = medicalFailures([
    ...rows,
    row(42, 'logistics', 0), refuel, row(42, 'logistics', 1),
  ], phases);
  assert.deepEqual(refuelOnly.filter(text => text.startsWith('during:')), [
    'during: kind 46 written while off: 2:13|B_Truck_01_fuel_F|2:14|2:11|3',
  ]);
});

test('a refuel amount more than half a litre from the vehicle fuel change fails', () => {
  const wrong = rows.map(entry => entry.kind === 46 && entry.fields[0] === '2:3' ? row(46, '2:3', 'B_Truck_01_fuel_F', '2:4', '2:1', 11) : entry);
  assert.deepEqual(medicalFailures(wrong, phases), ['before: refuel litres 11 not 12.3456']);
});

const failedPhase = { ...phases.before, revived: false };
const failedRows = rows
  .filter(entry => !(entry.kind === 8 && entry.fields[1] === '0' && entry.fields[0] === '2:2'))
  .map(entry => entry.kind === 45 && entry.fields[0] === '2:1' ? row(45, '2:1', '2:2', 0) : entry);

test('a CPR result pinned to 1 fails when the measured flag is 0', () => {
  const failures = phaseFailuresFrom(rows, failedPhase);
  assert.ok(failures.some(text => text.includes('CPR results') && text.includes('["2:1|2:2|1"]') && text.includes('["2:1|2:2|0"]')), failures.join('; '));
});

test('a CPR result that matches the measured flag passes a success and a failure', () => {
  assert.deepEqual(phaseFailuresFrom(rows, phases.before).filter(text => text.includes('CPR')), []);
  assert.deepEqual(phaseFailuresFrom(failedRows, failedPhase), []);
});

test('a successful CPR that wakes the patient passes, and a failed CPR that wakes the patient fails', () => {
  const woke = [...rows, row(7, '2:2', 0)];
  assert.deepEqual(medicalFailures(woke, phases).filter(text => text.includes('unconscious')), []);
  const failedWoke = [...failedRows, row(7, '2:2', 0)];
  const failures = phaseFailuresFrom(failedWoke, failedPhase);
  assert.ok(failures.some(text => text.includes('unconscious') && text.includes('2:2|0')), failures.join('; '));
});

function phaseFailuresFrom(entries, phase) {
  return medicalFailures(entries, { failed: phase }, ['failed']).filter(text => text.startsWith('failed: '));
}

const refuel = (sink, player, litres) => row(46, '2:9', 'B_Truck_01_fuel_F', sink, player, litres);
const caseLine = (name, values) => ` 1:00:00 [LCMED] (capture) INFO: case ${name} ${JSON.stringify(values)}`;

test('reads a refuel case line into its ids', () => {
  assert.deepEqual(casesFrom([caseLine('server-user', ['2:50', '2:51'])])['server-user'], ['2:50', '2:51']);
});

test('a filling tick recorded as -5 fails the vehicle and the container case, and 10 passes', () => {
  const cases = { 'vehicle-fill': ['2:40'], 'container-fill': ['2:41'] };
  const negative = caseFailures([refuel('2:40', '', -5), refuel('2:41', '', -5)], cases);
  assert.deepEqual(negative, ['vehicle-fill: litres -5 not 10 for 2:40', 'container-fill: litres -5 not 10 for 2:41']);
  assert.deepEqual(caseFailures([refuel('2:40', '', 10), refuel('2:41', '', 10)], cases), []);
});

test('a partial tick that is not the tank change fails, and the tank change passes', () => {
  const cases = { partial: ['2:42'], 'ratio-partial': ['2:43'] };
  const wrong = caseFailures([refuel('2:42', '', 99), refuel('2:43', '', 99)], cases);
  assert.deepEqual(wrong, ['partial: litres 99 not 4 for 2:42', 'ratio-partial: litres 99 not 4 for 2:43']);
  assert.deepEqual(caseFailures([refuel('2:42', '', 4), refuel('2:43', '', 4)], cases), []);
});

test('the row player is the user who moved the litres, and empty when none was seen', () => {
  const cases = {
    'server-user': ['2:50', '2:51'],
    'started-user': ['2:52', '2:53'],
    'no-user': ['2:57'],
  };
  const wrong = caseFailures([
    refuel('2:50', '', 2),
    refuel('2:52', '2:99', 1),
    refuel('2:57', '2:58', 1),
  ], cases);
  assert.deepEqual(wrong, [
    'server-user: player  not 2:51 for 2:50',
    'started-user: player 2:99 not 2:53 for 2:52',
    'no-user: player 2:58 not  for 2:57',
  ]);
  assert.deepEqual(caseFailures([
    refuel('2:50', '2:51', 2),
    refuel('2:52', '2:53', 1),
    refuel('2:57', '', 1),
  ], cases), []);
});

test('a player change keeps each player litres, and giving both to the latest player fails', () => {
  const cases = { 'later-user': ['2:54', '2:55', '2:56'] };
  assert.deepEqual(caseFailures([refuel('2:54', '2:56', 9)], cases), [
    'later-user: litres 0 not 7 for 2:54',
    'later-user: litres 9 not 2 for 2:54',
  ]);
  assert.deepEqual(caseFailures([
    refuel('2:54', '2:55', 7),
    refuel('2:54', '2:56', 2),
  ], cases), []);
});

test('split rows for one sink sum, a doubled or dropped amount fails, and a stop resets the handle', () => {
  const cases = {
    'two-nozzles': ['2:60', '2:61'],
    disconnect: ['2:62'],
    'sink-dead': ['2:63'],
    'area-off': ['2:64', 4, -1],
    'capture-stop': ['2:65', 7, -1],
    stuck: ['2:66', -1],
  };
  const rows = [
    refuel('2:60', '', 1), refuel('2:60', '', 2),
    refuel('2:61', '', 4),
    refuel('2:62', '', 2),
    refuel('2:63', '', 2),
    refuel('2:64', '', 2),
    refuel('2:65', '', 3),
    refuel('2:66', '', 1),
  ];
  assert.deepEqual(caseFailures(rows, cases), []);
  const doubled = caseFailures(rows.map(entry => entry.fields[2] === '2:60' ? refuel('2:60', '', 6) : entry), cases);
  assert.deepEqual(doubled, ['two-nozzles: litres 12 not 3 for 2:60']);
  const dropped = caseFailures(rows.filter(entry => !(entry.fields[2] === '2:60' && entry.fields[4] === '2')), cases);
  assert.deepEqual(dropped, ['two-nozzles: litres 1 not 3 for 2:60']);
  const stopped = { ...cases, 'area-off': ['2:64', -1, 4], 'capture-stop': ['2:65', 7, 7] };
  const handle = caseFailures([
    refuel('2:60', '', 3),
    refuel('2:61', '', 4),
    refuel('2:62', '', 2),
    refuel('2:63', '', 2),
    refuel('2:64', '', 2),
    refuel('2:65', '', 3),
    refuel('2:66', '', 1),
  ], stopped);
  assert.deepEqual(handle, ['area-off: handler -1 was not running', 'area-off: handler 4 not -1', 'capture-stop: handler 7 not -1']);
  assert.deepEqual(caseFailures([
    refuel('2:60', '', 3),
    refuel('2:61', '', 4),
    refuel('2:62', '', 2),
    refuel('2:63', '', 2),
    refuel('2:64', '', 2),
    refuel('2:65', '', 3),
    refuel('2:66', '', 1),
  ], cases), []);
});

test('same source and sink keeps both amounts, a carried sink drops the second, and a sub-centilitre row is required', () => {
  const cases = {
    'same-pair': ['2:70', '2:71', '2:72', '2:90', '2:91', '2:92'],
    'same-flush': ['2:73', '2:74', '2:75', '2:93', '2:94', '2:95'],
    'tank-pair': ['2:96', '2:97', '2:98', '2:99', '2:100', '2:101'],
    'tank-flush': ['2:102', '2:103', '2:104', '2:105', '2:106', '2:107'],
    restart: ['2:76', '2:77', '2:78'],
    reuse: ['2:80', '2:81'],
    'reuse-swept': ['2:82', '2:83'],
    dust: ['2:84'],
    'end-arg': ['2:85', 1],
    delayed: ['2:86', 2],
  };
  assert.deepEqual(caseFailures([
    refuel('2:70', '2:71', 3), refuel('2:70', '2:72', 4),
    refuel('2:90', '2:91', 3), refuel('2:90', '2:92', 4),
    refuel('2:73', '2:74', 3), refuel('2:73', '2:75', 4),
    refuel('2:93', '2:94', 3), refuel('2:93', '2:95', 4),
    refuel('2:96', '2:97', 3), refuel('2:96', '2:98', 4),
    refuel('2:99', '2:100', 3), refuel('2:99', '2:101', 4),
    refuel('2:102', '2:103', 3), refuel('2:102', '2:104', 4),
    refuel('2:105', '2:106', 3), refuel('2:105', '2:107', 4),
    refuel('2:76', '2:77', 3), refuel('2:76', '2:78', 2),
    refuel('2:80', '', 3), refuel('2:81', '', 4),
    refuel('2:82', '', 3), refuel('2:83', '', 4),
    refuel('2:84', '', 0),
    refuel('2:85', '', 1),
    refuel('2:86', '', 5),
  ], cases), []);
  assert.deepEqual(caseFailures([
    refuel('2:70', '2:71', 3),
    refuel('2:73', '2:74', 7),
    refuel('2:76', '2:78', 5),
    refuel('2:80', '', 7),
    refuel('2:82', '', 3),
    refuel('2:85', '', 1),
    refuel('2:86', '', 2),
  ], { ...cases, dust: ['2:84'], 'end-arg': ['2:85', 0], delayed: ['2:86', 0] }), [
    'delayed: open litres 0 not 2',
    'delayed: litres 2 not 5 for 2:86',
    'same-pair: litres 0 not 4 for 2:70',
    'same-pair: litres 0 not 3 for 2:90',
    'same-pair: litres 0 not 4 for 2:90',
    'same-flush: litres 7 not 3 for 2:73',
    'same-flush: litres 0 not 4 for 2:73',
    'same-flush: litres 0 not 3 for 2:93',
    'same-flush: litres 0 not 4 for 2:93',
    'tank-pair: litres 0 not 3 for 2:96',
    'tank-pair: litres 0 not 4 for 2:96',
    'tank-pair: litres 0 not 3 for 2:99',
    'tank-pair: litres 0 not 4 for 2:99',
    'tank-flush: litres 0 not 3 for 2:102',
    'tank-flush: litres 0 not 4 for 2:102',
    'tank-flush: litres 0 not 3 for 2:105',
    'tank-flush: litres 0 not 4 for 2:105',
    'restart: litres 0 not 3 for 2:76',
    'restart: litres 5 not 2 for 2:76',
    'reuse: litres 7 not 3 for 2:80',
    'reuse: litres 0 not 4 for 2:81',
    'reuse-swept: litres 0 not 4 for 2:83',
    'dust: no row for 2:84',
    'end-arg: open entries 0 after a non-zero check',
  ]);
});
