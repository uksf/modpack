const test = require('node:test');
const assert = require('node:assert/strict');
const { casesFrom, caseFailures, extraRefuelFailures, fillLitres, medicalFailures, REFUEL_CASES, phasesFrom } = require('./medical-rows');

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
  const negative = caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', -0.4)], cases);
  assert.ok(negative.some(text => text.includes('negative') && text.includes('-0.4')), negative.join('; '));
  assert.ok(negative.some(text => text.includes('litres 0 not 0.6')), negative.join('; '));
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
  assert.ok(caseFailures(duplicated, cases).some(text => text.includes('litres 7.5 not 3.75')));
  const halves = [
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.875),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.875),
  ];
  assert.ok(caseFailures(halves, cases).some(text => text.includes('1.875') && text.includes('hundredth')));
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

test('a server transfer sums positive litres of one tuple', () => {
  const cases = { transfer: ['2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75] };
  assert.deepEqual(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 3.75)], cases), []);
  assert.deepEqual(caseFailures([
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.25),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 2.5),
  ], cases), []);
  assert.deepEqual(caseFailures([
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.25),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 2.25),
  ], cases), ['transfer: litres 3.5 not 3.75 for 2:3 on 2:2']);
  assert.deepEqual(caseFailures([
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 1.25),
    refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:9', 2.5),
  ], cases), [
    'transfer: litres 1.25 not 3.75 for 2:3 on 2:2',
    'extra kind 46 identity 2:1|B_Truck_01_fuel_F|2:2|2:9|2.5',
  ]);
});

test('a null record for each required server case fails by name', () => {
  const cases = Object.fromEntries(REFUEL_CASES.map(name => [name, null]));
  assert.deepEqual(caseFailures([], cases, REFUEL_CASES), REFUEL_CASES.map(name => `${name}: null record`));
});

test('a phase line keeps the stop ratio apart from the later engine sample', () => {
  const phase = phasesFrom(['[LCMED] (capture) INFO: phase before ["2:1","2:2","2:3","B_Truck_01_fuel_F","2:4",2,true,true,true,"2:9",1,"ok",2,4]']).before;
  assert.equal(phase.litres, 2);
  assert.equal(phase.engineLitres, 2);
  assert.equal(phase.stopLitres, 4);
});

test('a later known player does not rewrite an open empty row', () => {
  const cases = { 'late-player': ['2:1', 'B_Truck_01_fuel_F', '2:2', '', 4] };
  assert.deepEqual(caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', 4)], cases), []);
  const adopted = caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '2:3', 4)], cases);
  assert.ok(adopted.some(text => text.includes('identity') && text.includes('2:3')));
  const zero = caseFailures([refuel('2:1', 'B_Truck_01_fuel_F', '2:2', '', 0)], cases);
  assert.ok(zero.some(text => text.includes('zero')));
});
