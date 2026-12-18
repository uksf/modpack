const test = require('node:test');
const assert = require('node:assert/strict');
const { consumeKind46 } = require('./kind46');
const { clientRefuelFailures } = require('./medical-rows');
const { roundClientRefuelFailures } = require('./capture-round');

const row = (...fields) => ({ kind: 46, fields });
const spec = { name: 'transfer', source: 's', sourceClass: 'c', sink: 'k', player: 'p', litres: 4, tolerance: 1, mode: 'sum', count: 1 };
const refuel = (source, sourceClass, sink, player, litres) => ({ kind: 46, fields: [source, sourceClass, sink, player, litres].map(String) });
const marker = (area, state) => ({ kind: 42, fields: [area, state] });
const step = (name, state) => marker(`refuel:${name}`, state);

test('an extra +1 L row on a correct transfer is not absorbed by the tick tolerance', () => {
  const failures = consumeKind46([row('s', 'c', 'k', 'p', 4), row('s', 'c', 'k', 'p', 1)], [spec]);
  assert.deepEqual(failures, ['transfer: 2 rows not 1 for p on k: s|c|k|p|4, s|c|k|p|1']);
});

test('an extra -1 L row on a correct transfer is named and not consumed', () => {
  const failures = consumeKind46([row('s', 'c', 'k', 'p', 4), row('s', 'c', 'k', 'p', -1)], [spec]);
  assert.deepEqual(failures, ['extra kind 46 negative s|c|k|p|-1']);
});

test('two equal writes pass when the spec expects both', () => {
  const expected = { ...spec, litres: 8, tolerance: 0.01, count: 2 };
  assert.deepEqual(consumeKind46([row('s', 'c', 'k', 'p', 4), row('s', 'c', 'k', 'p', 4)], [expected]), []);
});

test('a logistics-span row inside the global off window is not part of the post sum', () => {
  const logistics = ['2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10, 4, 8, 'logistics', 2];
  const rows = [
    step('client-logistics-pre', 'start'),
    refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 10),
    step('client-logistics-pre', 'stop'),
    marker('logistics', '0'),
    marker('logistics', '1'),
    step('client-logistics-post', 'start'),
    refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 4),
    step('client-logistics-post', 'stop'),
    marker('all', '0'),
    refuel('2:20', 'B_Truck_01_fuel_F', '2:21', '2:9', 1),
    marker('all', '1'),
  ];
  const failures = clientRefuelFailures(rows, {}, { 'client-logistics': logistics });
  assert.deepEqual(failures, [
    'client-pause: case not logged',
    'extra kind 46 duplicated 2:20|B_Truck_01_fuel_F|2:21|2:9|1',
  ]);
});

test('a pause-span row before the fixture starts is outside the pre window', () => {
  const pause = ['2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 16, 6, 8, 'all', 2];
  const rows = [
    refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 1),
    marker('logistics', '1'),
    step('client-pause-pre', 'start'),
    refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 16),
    step('client-pause-pre', 'stop'),
    marker('all', '0'),
    marker('all', '1'),
    step('client-pause-post', 'start'),
    refuel('2:10', 'B_Truck_01_fuel_F', '2:11', '2:9', 6),
    step('client-pause-post', 'stop'),
  ];
  const failures = clientRefuelFailures(rows, {}, { 'client-pause': pause });
  assert.deepEqual(failures, [
    'client-logistics: case not logged',
    'extra kind 46 duplicated 2:10|B_Truck_01_fuel_F|2:11|2:9|1',
  ]);
});

test('a kind 46 row on a round-scenario client spool is named', () => {
  const failures = roundClientRefuelFailures([
    { producerId: '1', rawRows: [row('s', 'c', 'k', 'p', 4)] },
    { producerId: '3', rawRows: [row('s', 'c', 'k', 'p', 1)] },
  ]);
  assert.deepEqual(failures, ['producer 3: kind 46 s|c|k|p|1']);
});
