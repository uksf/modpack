const { test } = require('node:test');
const assert = require('node:assert/strict');
const { applyStatisticsMode, segmentRun, segmentsForRun, statisticsPersisted, persistedVerdict } = require('./parity-check');

const outcomes = [{ name: 'direct kills', path: ['kills', 'direct'], value: 3 }];
const matching = { players: { P1: { kills: { direct: 3 }, distanceOnFoot: 80 } } };

test('an explicit statistics mode overrides the inherited setting', () => {
  assert.equal(applyStatisticsMode({ Telemetry__Statistics: 'false' }, { telemetryStatistics: true }).Telemetry__Statistics, 'true');
  assert.equal(applyStatisticsMode({ Telemetry__Statistics: 'true' }, { telemetryStatistics: false }).Telemetry__Statistics, 'false');
  const inherited = applyStatisticsMode({ Telemetry__Statistics: 'true' }, {});
  assert.equal(Object.hasOwn(inherited, 'Telemetry__Statistics'), false);
});

test('a foreign segment in a reused folder is not a segment for this run', () => {
  const folder = [
    { file: 'this.seg.gz', header: 'H\tthis-run\t1\t0\t1' },
    { file: 'foreign.seg.gz', header: 'H\tother-run\t1\t0\t1' },
  ];
  assert.equal(segmentRun(folder[1].header), 'other-run');
  assert.deepEqual(segmentsForRun(folder, 'this-run').map(entry => entry.file), ['this.seg.gz']);
});

test('an fps-only player row is not persisted telemetry statistics', () => {
  const fpsOnly = { players: { P1: { fpsMin: 9, fpsMax: 197 } }, mission: { vehiclesDestroyed: 0 } };
  assert.equal(statisticsPersisted(fpsOnly, 'P1'), false);
  assert.match(persistedVerdict(fpsOnly, 'P1', outcomes, matching)[0].detail, /not persisted/);
});

test('telemetry persistence disabled fails even when the offline builder returns the expected numbers', () => {
  const verdict = persistedVerdict(null, 'P1', outcomes, matching);
  assert.equal(verdict.length, 1);
  assert.equal(verdict[0].passed, false);
  assert.match(verdict[0].detail, /not persisted/);
  assert.equal(persistedVerdict(matching, 'P1', outcomes, { players: { P1: { kills: { direct: 99 } } } })[0].passed, true);
});
