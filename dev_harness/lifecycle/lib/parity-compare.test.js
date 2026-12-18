const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compare, table } = require('./parity-compare');

test('a matching rifle kill is not a difference', () => {
  const player = { totalShots: 4, kills: { direct: 1, indirect: 0 } };
  const result = compare({ players: { P1: player }, mission: { vehiclesDestroyed: 0 } }, { players: { P1: player }, mission: { vehiclesDestroyed: 0 } });
  assert.deepEqual(result.rows, []);
  assert.equal(result.unexplained.length, 0);
});

test('a telemetry-only method bucket is explained and a shot mismatch is not', () => {
  const result = compare(
    { players: { P1: { totalShots: 2, kills: { direct: 1 } } }, mission: { vehiclesDestroyed: 1 } },
    {
      players: { P1: { totalShots: 3, kills: { direct: 1, asUavOperator: 1 } } },
      mission: { vehiclesDestroyed: 1, killsByMethod: { direct: 1 } },
    },
  );
  assert.deepEqual(result.unexplained.map(row => row.path), ['players.P1.totalShots']);
  assert.equal(result.rows.find(row => row.path === 'players.P1.totalShots').difference, 1);
  assert.match(result.rows.find(row => row.path === 'mission.killsByMethod.direct').reason, /vehiclesDestroyed/);
  assert.match(table(result.rows), /UNEXPLAINED/);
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
