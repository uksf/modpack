const test = require('node:test');
const assert = require('node:assert/strict');
const { clientStepFailures } = require('./refuel-steps');

const TRUCK = 'B_Truck_01_fuel_F';
const refuel = (source, sink, litres) => ({ kind: 46, fields: [source, TRUCK, sink, '2:9', litres].map(String) });
const marker = (area, state) => ({ kind: 42, fields: [area, state] });
const phaseOf = (truck, car, litres) => ({ truck, truckClass: TRUCK, car, litres, player: '2:9', tick: 1, ack: 'ok' });
const phases = () => ({ before: phaseOf('2:30', '2:31', 20), full: phaseOf('2:40', '2:41', 60), after: phaseOf('2:50', '2:51', 10) });

function span(name, area, source, sink, before, during, after) {
  return [
    marker(`refuel:${name}`, 'start'),
    ...before.map(litres => refuel(source, sink, litres)),
    marker(area, '0'),
    ...during.map(litres => refuel(source, sink, litres)),
    marker(area, '1'),
    ...after.map(litres => refuel(source, sink, litres)),
    marker(`refuel:${name}`, 'stop'),
  ];
}

function rowsFor(logistics, pause) {
  return [
    marker('refuel:before', 'start'), refuel('2:30', '2:31', 20), marker('refuel:before', 'stop'),
    marker('refuel:full', 'start'), refuel('2:40', '2:41', 60), marker('refuel:full', 'stop'),
    ...logistics,
    marker('refuel:after', 'start'), refuel('2:50', '2:51', 10), marker('refuel:after', 'stop'),
    ...pause,
  ];
}

function cases(logisticsMoved, pauseMoved, tick) {
  return {
    'client-logistics': ['2:20', TRUCK, '2:21', '2:9', logisticsMoved, tick, 'ok'],
    'client-pause': ['2:10', TRUCK, '2:11', '2:9', pauseMoved, tick, 'ok'],
  };
}

const check = (rows, caseSet) => clientStepFailures(rows, phases(), caseSet, '2');
const logistics = (before, during, after) => span('client-logistics', 'logistics', '2:20', '2:21', before, during, after);
const pause = (before, during, after) => span('client-pause', 'all', '2:10', '2:11', before, during, after);

test('captured 10.05, 4, 10.04 and 5.94 litre switch sides pass against fuel moved', () => {
  const rows = rowsFor(logistics([10.05], [], [4]), pause([10.04], [], [5.94]));
  assert.deepEqual(check(rows, cases(40.05, 24.04, 2)), []);
});

test('a missing row after the on marker fails', () => {
  const rows = rowsFor(logistics([10.05], [], []), pause([10.04], [], [5.94]));
  assert.deepEqual(check(rows, cases(40.05, 24.04, 2)), ['client-logistics: no positive row after on']);
});

test('a missing row before the off marker fails', () => {
  const rows = rowsFor(logistics([], [], [4]), pause([10.04], [], [5.94]));
  assert.deepEqual(check(rows, cases(40.05, 24.04, 2)), ['client-logistics: no positive row before off']);
});

test('a kind 46 row inside the off window fails', () => {
  const rows = rowsFor(logistics([10.05], [1], [4]), pause([10.04], [], [5.94]));
  assert.deepEqual(check(rows, cases(40.05, 24.04, 2)), [
    `producer 2: kind 46 while logistics off: 2:20|${TRUCK}|2:21|2:9|1`,
  ]);
});

test('enabled litres over the fuel moved plus one tick fail', () => {
  const under = rowsFor(logistics([10], [], [4]), pause([10], [], [4]));
  assert.deepEqual(check(under, cases(12, 12, 2)), []);
  const over = rowsFor(logistics([10], [], [6]), pause([10], [], [4]));
  assert.deepEqual(check(over, cases(12, 12, 2)), [
    `client-logistics: litres 16 over 12 within one 2 L tick for 2:20|${TRUCK}|2:21|2:9`,
  ]);
});
