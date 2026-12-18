const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compare, table } = require('./parity-compare');

test('a matching rifle kill is not a difference', () => {
  const player = { totalShots: 4, kills: { direct: 1, indirect: 0 } };
  const result = compare({ players: { P1: player }, mission: { vehiclesDestroyed: 0 } }, { players: { P1: player }, mission: { vehiclesDestroyed: 0 } });
  assert.deepEqual(result.rows, []);
  assert.equal(result.unexplained.length, 0);
});

test('an expected telemetry method is explained and an unknown method is not', () => {
  const result = compare(
    { players: { P1: { totalShots: 2, kills: { direct: 1 } } }, mission: { vehiclesDestroyed: 1 } },
    {
      players: { P1: { totalShots: 3, kills: { direct: 1, asUavOperator: 1 } } },
      mission: { vehiclesDestroyed: 1, killsByMethod: { direct: 1, typo: 0 } },
    },
    [],
    { 'mission.killsByMethod.direct': 1 },
  );
  assert.deepEqual(result.unexplained.map(row => row.path).sort(), ['mission.killsByMethod.typo', 'players.P1.kills.asUavOperator', 'players.P1.totalShots']);
  assert.equal(result.rows.find(row => row.path === 'players.P1.totalShots').difference, 1);
  assert.match(result.rows.find(row => row.path === 'mission.killsByMethod.direct').reason, /scenario expected/);
  assert.match(table(result.rows), /UNEXPLAINED/);
});

test('float noise under a thousandth is not a difference', () => {
  const result = compare(
    { players: { P1: { totalDamageDealt: 8.942113 } }, mission: {} },
    { players: { P1: { totalDamageDealt: 8.942 } }, mission: {} },
  );
  assert.deepEqual(result.rows, []);
});

test('an allow entry with a bound does not hide a larger gap', () => {
  const allow = [{ pattern: '^players\\.[^.]+\\.kills\\.direct$', reason: 'civilian split', maxAbs: 2 }];
  const small = compare(
    { players: { P1: { kills: { direct: 3 } } }, mission: {} },
    { players: { P1: { kills: { direct: 1 } } }, mission: {} },
    allow,
  );
  const large = compare(
    { players: { P1: { kills: { direct: 5 } } }, mission: {} },
    { players: { P1: { kills: { direct: 1 } } }, mission: {} },
    allow,
  );
  assert.equal(small.unexplained.length, 0, small.unexplained.map(row => row.path).join(','));
  assert.deepEqual(large.unexplained.map(row => row.path), ['players.P1.kills.direct']);
});

test('the shipped allow list does not hide a removed kill, zeroed travel, or an unknown key', () => {
  const allow = require('./parity-allow.json');
  const result = compare(
    {
      players: { P1: { distanceOnFoot: 80, distanceInVehicle: 160, totalFuelLitres: 34.5, totalDamageDealt: 5, kills: { direct: 4 }, killsByWeapon: { arifle_MX_F: { count: 3 } } } },
      mission: { vehiclesDestroyed: 1 },
    },
    {
      players: { P1: { distanceOnFoot: 0, distanceInVehicle: 0, totalFuelLitres: 0, totalDamageDealt: 0, kills: { direct: 2 }, killsByWeapon: { arifle_MX_F: { count: 1 } } } },
      mission: { vehiclesDestroyed: 0, killsByMethod: { typo: 1 } },
    },
    allow,
  );
  const unexplained = result.unexplained.map(row => row.path);
  for (const path of [
    'players.P1.distanceOnFoot',
    'players.P1.distanceInVehicle',
    'players.P1.totalFuelLitres',
    'players.P1.totalDamageDealt',
    'players.P1.killsByWeapon.arifle_MX_F.count',
    'mission.vehiclesDestroyed',
    'mission.killsByMethod.typo',
  ]) {
    assert.equal(unexplained.includes(path), true, `${path} was hidden: ${unexplained.join(', ')}`);
  }
});

test('an explicit allow-list entry explains a named fuel difference', () => {
  const result = compare(
    { players: { P1: { totalFuelLitres: 4 } }, mission: {} },
    { players: { P1: { totalFuelLitres: 9 } }, mission: {} },
    [{ pattern: '^players\\.[^.]+\\.totalFuelLitres$', reason: 'kind 25 carries vanilla fuelCapacity, statistics uses ACE capacity' }],
  );
  assert.equal(result.unexplained.length, 0, result.unexplained.map(row => row.path).join(','));
  assert.match(result.rows[0].reason, /vanilla fuelCapacity/);
});
