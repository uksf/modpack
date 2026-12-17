const test = require('node:test');
const assert = require('node:assert/strict');
const { phasesFrom, medicalFailures } = require('./medical-rows');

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

test('a refuel amount more than half a litre from the vehicle fuel change fails', () => {
  const wrong = rows.map(entry => entry.kind === 46 && entry.fields[0] === '2:3' ? row(46, '2:3', 'B_Truck_01_fuel_F', '2:4', '2:1', 11) : entry);
  assert.deepEqual(medicalFailures(wrong, phases), ['before: refuel litres 11 not 12.3456']);
});
