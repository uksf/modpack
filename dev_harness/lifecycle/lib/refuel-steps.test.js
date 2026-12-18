const test = require('node:test');
const assert = require('node:assert/strict');
const { clientRefuelFailures } = require('./medical-rows');

const refuel = (source, sourceClass, sink, player, litres) => ({ kind: 46, fields: [source, sourceClass, sink, player, litres].map(String) });
const marker = (area, state) => ({ kind: 42, fields: [area, state] });
const step = (name, state) => marker(`refuel:${name}`, state);
const around = (name, ...rows) => [step(name, 'start'), ...rows, step(name, 'stop')];

const logistics = ['2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10, 4, 8, 'logistics', 2, 4, 4];
const pause = ['2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 16, 6, 8, 'all', 2, 4, 4];
const cases = { 'client-logistics': logistics, 'client-pause': pause };

function spanRows() {
  return [
    ...around('client-logistics-pre', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10)),
    marker('logistics', '0'),
    marker('logistics', '1'),
    ...around('client-logistics-post', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 4)),
    ...around('client-pause-pre', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 16)),
    marker('all', '0'),
    marker('all', '1'),
    ...around('client-pause-post', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 6)),
  ];
}

const phase = {
  truck: '2:30', truckClass: 'B_Truck_01_fuel_F', car: '2:31', litres: 20, player: '2:9', tick: 1, elapsed: 12,
};

test('a lone logistics post row moved past the step stop is rejected', () => {
  const rows = [
    ...around('client-logistics-pre', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10)),
    marker('logistics', '0'),
    marker('logistics', '1'),
    step('client-logistics-post', 'start'),
    step('client-logistics-post', 'stop'),
    refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 4),
    ...around('client-pause-pre', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 16)),
    marker('all', '0'),
    marker('all', '1'),
    ...around('client-pause-post', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 6)),
  ];
  const failures = clientRefuelFailures(rows, {}, cases);
  assert.deepEqual(failures, [
    'client-logistics post: 0 rows not 1 for 2:9 on 2:21',
    'extra kind 46 duplicated 2:20|B_Truck_01_fuel_F|2:21|2:9|4',
  ]);
});

test('a lone pause pre row moved before the step start is rejected', () => {
  const rows = [
    ...around('client-logistics-pre', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10)),
    marker('logistics', '0'),
    marker('logistics', '1'),
    ...around('client-logistics-post', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 4)),
    refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 16),
    step('client-pause-pre', 'start'),
    step('client-pause-pre', 'stop'),
    marker('all', '0'),
    marker('all', '1'),
    ...around('client-pause-post', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 6)),
  ];
  const failures = clientRefuelFailures(rows, {}, cases);
  assert.deepEqual(failures, [
    'client-pause pre: 0 rows not 1 for 2:8 on 2:11',
    'extra kind 46 duplicated 2:10|B_Truck_01_fuel_F|2:11|2:8|16',
  ]);
});

test('a medical off before a logistics post row does not reject that row', () => {
  const rows = [
    ...around('client-logistics-pre', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10)),
    marker('logistics', '0'),
    marker('logistics', '1'),
    marker('medical', '0'),
    ...around('client-logistics-post', refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 4)),
    ...around('client-pause-pre', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 16)),
    marker('all', '0'),
    marker('all', '1'),
    ...around('client-pause-post', refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:8', 6)),
  ];
  assert.deepEqual(clientRefuelFailures(rows, {}, cases), []);
});

test('an after row following global resume is rejected when all off follows logistics on', () => {
  const after = { ...phase, litres: 4, elapsed: 4 };
  const rows = [
    step('after', 'start'),
    step('after', 'stop'),
    marker('logistics', '0'),
    marker('logistics', '1'),
    marker('all', '0'),
    marker('all', '1'),
    refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 4),
  ];
  const failures = clientRefuelFailures(rows, { after }, cases);
  assert.deepEqual(failures.filter(text => text.startsWith('after:') || text.includes('2:30|B_Truck_01_fuel_F|2:31|2:9|4')), [
    'after: 0 rows not 1 for 2:9 on 2:31',
    'extra kind 46 identity 2:30|B_Truck_01_fuel_F|2:31|2:9|4',
  ]);
});

test('a fill under 30 s with one row passes', () => {
  const rows = [
    marker('logistics', '0'),
    marker('logistics', '1'),
    ...around('before', refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 20)),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(rows, { before: phase }, cases), []);
});

test('a fill over 30 s passes with a periodic row and a positive final row, and a third row is rejected', () => {
  const full = { ...phase, elapsed: 35 };
  const pair = [
    ...around('full', refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 12), refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 8)),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(pair, { full }, cases), []);
  const third = [
    step('full', 'start'),
    refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 12),
    refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 8),
    refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 1),
    step('full', 'stop'),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(third, { full }, cases), [
    'full: 3 rows not 2 for 2:9 on 2:31: 2:30|B_Truck_01_fuel_F|2:31|2:9|12, 2:30|B_Truck_01_fuel_F|2:31|2:9|8, 2:30|B_Truck_01_fuel_F|2:31|2:9|1',
  ]);
});

test('two equal expected writes pass, one missing write fails, and the tick tolerance is one tick', () => {
  const full = { ...phase, litres: 8, tick: 1, elapsed: 35 };
  const equal = [
    ...around('full', refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 4), refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 4)),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(equal, { full }, cases), []);
  const missing = [
    ...around('full', refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 8)),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(missing, { full }, cases), [
    'full: 1 rows not 2 for 2:9 on 2:31: 2:30|B_Truck_01_fuel_F|2:31|2:9|8',
  ]);
  const onTick = [
    marker('logistics', '0'),
    marker('logistics', '1'),
    ...around('before', refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 11)),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(onTick, { before: { ...phase, litres: 10, tick: 1, elapsed: 5 } }, cases), []);
  const outside = [
    marker('logistics', '0'),
    marker('logistics', '1'),
    ...around('before', refuel('2:30', 'B_Truck_01_fuel_F', '2:31', '2:9', 11.01)),
    ...spanRows(),
  ];
  assert.deepEqual(clientRefuelFailures(outside, { before: { ...phase, litres: 10, tick: 1, elapsed: 5 } }, cases), [
    'before: litres 11.01 not 10 for 2:9 on 2:31',
  ]);
});
