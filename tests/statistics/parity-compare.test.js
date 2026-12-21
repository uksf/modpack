const { test } = require('node:test');
const assert = require('node:assert/strict');
const { differences, table, expect } = require('./parity-compare');

const EXPECTED = [
  { name: 'rifle kill', path: ['killsByWeapon', 'arifle_MX_F', 'count'], value: 1 },
  { name: 'charge kill', path: ['killsByTargetType', 'infantry', 'types', 'O_Soldier_AR_F'], value: 1 },
  { name: 'foot metres', path: ['distanceOnFoot'], value: 80, tolerance: 10 },
  { name: 'vehicles destroyed', path: ['mission', 'vehiclesDestroyed'], value: 2 },
];

function telemetry(player, mission = { vehiclesDestroyed: 2 }) {
  return {
    players: {
      P1: {
        killsByWeapon: { arifle_MX_F: { count: 1 } },
        killsByTargetType: { infantry: { types: { O_Soldier_AR_F: 1 } } },
        distanceOnFoot: 84,
        ...player,
      },
    },
    mission,
  };
}

const failed = results => results.filter(result => !result.passed).map(result => result.name);

test('every named outcome passes when each literal value is met', () => {
  assert.deepEqual(failed(expect(telemetry(), 'P1', EXPECTED)), []);
});

test('a missing rifle kill fails by name', () => {
  const results = expect(telemetry({ killsByWeapon: {} }), 'P1', EXPECTED);
  assert.deepEqual(failed(results), ['rifle kill']);
  assert.match(results[0].detail, /killsByWeapon\.arifle_MX_F\.count expected 1, got undefined/);
});

test('an extra vehicle death fails even when the kills are right', () => {
  assert.deepEqual(failed(expect(telemetry({}, { vehiclesDestroyed: 3 }), 'P1', EXPECTED)), ['vehicles destroyed']);
});

test('travel outside the stated tolerance fails and a misspelled key never passes', () => {
  assert.deepEqual(failed(expect(telemetry({ distanceOnFoot: 91 }), 'P1', EXPECTED)), ['foot metres']);
  assert.deepEqual(failed(expect(telemetry({ killsByTargetType: { infantry: { types: { O_Soldier_Ar_F: 1 } } } }), 'P1', EXPECTED)), ['charge kill']);
});

test('the difference table lists only changed figures and treats a missing leaf as zero', () => {
  const rows = differences(
    { players: { P1: { totalShots: 4, kills: { direct: 1 }, totalFuelLitres: 34.58 } }, mission: { vehiclesDestroyed: 1 } },
    { players: { P1: { totalShots: 4, kills: { direct: 1, indirect: 0 }, totalFuelLitres: 34.5801 } }, mission: { vehiclesDestroyed: 2 } },
  );
  assert.deepEqual(rows, [{ path: 'mission.vehiclesDestroyed', legacy: 1, telemetry: 2 }]);
  assert.equal(table(rows), '| figure | legacy | telemetry |\n| --- | --- | --- |\n| mission.vehiclesDestroyed | 1 | 2 |');
});
