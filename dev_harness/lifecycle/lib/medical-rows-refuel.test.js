const test = require('node:test');
const assert = require('node:assert/strict');
const { casesFrom, caseFailures, extraRefuelFailures, fillLitres, medicalFailures } = require('./medical-rows');

const row = (kind, ...fields) => ({ kind, fields: fields.map(String) });
const refuel = (source, sourceClass, sink, player, litres) => row(46, source, sourceClass, sink, player, litres);
const caseLine = (name, values) => ` 1:00:00 [LCMED] (capture) INFO: case ${name} ${JSON.stringify(values)}`;

test('reads a refuel case line into its ids', () => {
  assert.deepEqual(casesFrom([caseLine('transfer', ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75])])['transfer'], ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75]);
});

test('a negative fill tick is the rate plus the report, and the raw negative fails', () => {
  assert.equal(fillLitres(-1, 1, 10, 0, -0.4), 0.6);
  assert.equal(fillLitres(2, 1, 10, 0, -0.5), 1.5);
  assert.equal(fillLitres(-1, 1, 10, 1, -3), 7);
  const cases = { fill: ['2:1', 'B_Truck_01_fuel_F', '2:2', '', -1, 1, 10, 0, -0.4] };
  assert.deepEqual(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', 0.6)], cases), []);
  assert.ok(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', -0.4)], cases).some(text => text.includes('litres -0.4 not 0.6')));
});

test('two nozzles and a player change keep each identity, and a swapped or extra row fails', () => {
  const cases = {
    'two-nozzles': ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3, '2:4', 'B_Truck_01_fuel_F', '2:5', 4],
    'player-change': ['2:6', 'B_Truck_01_fuel_F', '2:7', '2:8', 7, '2:9', 2],
  };
  const rows = [
    refuel('2:4', 'B_Truck_01_fuel_F', '2:2', '2:5', 4),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3),
    refuel('2:6', 'B_Truck_01_fuel_F', '2:7', '2:8', 7),
    refuel('2:6', 'B_Truck_01_fuel_F', '2:7', '2:9', 2),
  ];
  assert.deepEqual(caseFailures(rows, cases), []);
  const swapped = caseFailures([
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 4),
    refuel('2:4', 'B_Truck_01_fuel_F', '2:2', '2:5', 3),
    ...rows.slice(2),
  ], cases);
  assert.ok(swapped.some(text => text.includes('litres 4 not 3')) && swapped.some(text => text.includes('litres 3 not 4')));
  const extra = caseFailures([...rows, refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:99', 1)], cases);
  assert.ok(extra.some(text => text.includes('identity') && text.includes('2:99')));
  const wrongClass = caseFailures(rows.map(entry => entry.fields[2] === '2:7' ? refuel('2:6', 'Car', '2:7', entry.fields[3], entry.fields[4]) : entry), cases);
  assert.ok(wrongClass.some(text => text.includes('identity') && text.includes('Car')));
});

test('a non-finite litre, a duplicate and an unknown sink fail', () => {
  const cases = { transfer: ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75] };
  assert.ok(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 'nope')], cases).some(text => text.includes('not finite')));
  const duplicated = [
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75),
  ];
  assert.ok(caseFailures(duplicated, cases).some(text => text.includes('duplicated')));
  const halves = [
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.875),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.875),
  ];
  assert.ok(caseFailures(halves, cases).some(text => text.includes('not 3.75')));
  assert.deepEqual(extraRefuelFailures([refuel('9', 'B_Truck_01_fuel_F', '8', '', 1)], {}, cases), ['extra kind 46 9|B_Truck_01_fuel_F|8||1']);
});

test('a stale handler that is still running is named, and a removed one passes', () => {
  const open = { stale: ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1, 4, 8] };
  assert.deepEqual(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1)], open), [
    'stale: handler 4 not -1',
    'stale: elapsed 8 over 6 s',
  ]);
  assert.deepEqual(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1)], {
    stale: ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1, -1, 5.2],
  }), []);
});

test('a phase refuel more than 0.01 L from the fuel change fails, and a non-finite litre is named', () => {
  const phases = { before: { medic: '2:1', patient: '2:2', truck: '2:3', truckClass: 'B_Truck_01_fuel_F', car: '2:4', litres: 12.3456, arrested: true, revived: true, player: '2:1' } };
  const base = [
    row(44, '2:1', '2:2', 'leftarm', 'BasicBandage', 'ACE_fieldDressing', 1),
    row(44, '2:1', '2:2', 'leftleg', 'Splint', 'ACE_splint', 0),
    row(7, '2:2', 1),
    row(8, '2:2', 1),
    row(44, '2:1', '2:2', 'body', 'CPR', '', 1),
    row(45, '2:1', '2:2', 1),
    row(8, '2:2', 0),
    row(7, '2:2', 0),
  ];
  const close = medicalFailures([...base, refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:1', 12.35)], phases, ['before']);
  assert.deepEqual(close, []);
  const off = medicalFailures([...base, refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:1', 12.36)], phases, ['before']);
  assert.deepEqual(off, [
    'before: litres 12.36 not 12.3456 for 2:1 on 2:4',
    'extra kind 46 identity 2:3|B_Truck_01_fuel_F|2:4|2:1|12.36',
  ]);
  const nan = medicalFailures([...base, refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:1', 'nope')], phases, ['before']);
  assert.ok(nan.some(text => text.includes('not finite')));
  const empty = medicalFailures([...base, refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '', 12.35)], phases, ['before']);
  assert.ok(empty.some(text => text.includes('identity') && text.includes('2:3|B_Truck_01_fuel_F|2:4||12.35')));
  assert.ok(empty.some(text => text.includes('for 2:1 on 2:4')));
});

test('a later known player does not rewrite an open empty row', () => {
  const cases = { 'late-player': ['2:1', 'B_Truck_01_fuel_F', '2:2', '', 4] };
  assert.deepEqual(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', 4)], cases), []);
  const adopted = caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 4)], cases);
  assert.ok(adopted.some(text => text.includes('identity') && text.includes('2:3')));
  const zero = caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', 0)], cases);
  assert.ok(zero.some(text => text.includes('zero')));
});

test('a during-only sink after resume fails, and a real transfer allows one tick', () => {
  const { clientRefuelFailures } = require('./medical-rows');
  const phase = {
    truck: '2:3', truckClass: 'B_Truck_01_fuel_F', car: '2:4', litres: 20, player: '2:9', tick: 10,
  };
  const during = { car: '2:14' };
  const bounded = rows => [row(42, 'refuel:before', 'start'), ...rows, row(42, 'refuel:before', 'stop')];
  const rows = [
    ...bounded([refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:9', 20)]),
    row(42, 'logistics', 0),
    row(42, 'logistics', 1),
    refuel('2:13', 'B_Truck_01_fuel_F', '2:14', '2:9', 8),
  ];
  const failures = clientRefuelFailures(rows, { before: phase, during }, {});
  assert.ok(failures.some(text => text.includes('2:14')));
  const within = clientRefuelFailures(bounded([
    refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:9', 12),
    refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:9', 12),
  ]), { before: { ...phase, litres: 20 } }, {});
  assert.ok(within.some(text => text.includes('2 rows not 1') && text.includes('2:3|B_Truck_01_fuel_F|2:4|2:9|12')));
  const both = clientRefuelFailures(bounded([
    refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:9', 12),
    refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:9', 12),
  ]), { before: { ...phase, litres: 24, elapsed: 35, tick: 0.01 } }, {});
  assert.deepEqual(both, ['client-logistics: case not logged', 'client-pause: case not logged']);
  const over = clientRefuelFailures(bounded([
    refuel('2:3', 'B_Truck_01_fuel_F', '2:4', '2:9', 40),
  ]), { before: phase }, {});
  assert.ok(over.some(text => text.includes('not 20')));
});

test('client-pause litres follow the client off and on markers', () => {
  const { clientRefuelFailures } = require('./medical-rows');
  const pause = ['2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 16, 6, 8, 'all', 2];
  const before = refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 16);
  const after = refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 6);
  const rows = [row(42, 'refuel:client-pause-pre', 'start'), before, row(42, 'refuel:client-pause-pre', 'stop'), row(42, 'all', 0), row(42, 'all', 1), row(42, 'refuel:client-pause-post', 'start'), after, row(42, 'refuel:client-pause-post', 'stop')];
  const failures = clientRefuelFailures(rows, {}, { 'client-pause': pause });
  assert.deepEqual(failures.filter(text => text.startsWith('client-pause')), []);
  const windowed = [row(42, 'refuel:client-pause-pre', 'start'), before, row(42, 'refuel:client-pause-pre', 'stop'), row(42, 'all', 0), refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 4), row(42, 'all', 1), row(42, 'refuel:client-pause-post', 'start'), after, row(42, 'refuel:client-pause-post', 'stop')];
  const inWindow = clientRefuelFailures(windowed, {}, { 'client-pause': pause });
  assert.ok(inWindow.some(text => text === 'client-pause: kind 46 in the off window: 2:10|B_Truck_01_fuel_F|2:11|2:9|4'));
  const copied = clientRefuelFailures(rows, {}, { 'client-pause': pause }, [before]);
  assert.ok(copied.some(text => text === 'server copy 2:10|B_Truck_01_fuel_F|2:11|2:9|16'));
});
