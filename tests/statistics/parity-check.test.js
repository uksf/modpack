const { test } = require('node:test');
const assert = require('node:assert/strict');
const { afterStampWait, archiveFailure, applyStatisticsMode, parityStampReady, producersSealed, segmentRun, segmentsForRun, statisticsPersisted, persistedVerdict } = require('./parity-check');

const outcomes = [{ name: 'direct kills', path: ['kills', 'direct'], value: 3 }];
const matching = { players: { P1: { kills: { direct: 3 }, distanceOnFoot: 80 } } };

test('the archive must hold exactly the stamped segments of this run', () => {
  assert.equal(archiveFailure({ indexed: 2, selected: 2, foreign: 0 }, 2), '');
  assert.equal(archiveFailure({ indexed: 2, selected: 2, foreign: 0 }, 1), 'archive index has 2 segments, stamp has 1');
  assert.equal(archiveFailure({ indexed: 1, selected: 0, foreign: 0 }, 1), 'archive has 0 readable segments, stamp has 1');
  assert.equal(archiveFailure({ indexed: 2, selected: 1, foreign: 1 }, 1), 'archive has 1 segments from another run');
});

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

function stamped(run, segments) {
  return { players: matching.players, mission: { vehiclesDestroyed: 0, telemetryRun: run, telemetrySegments: segments } };
}

test('an fps-only player row is not persisted telemetry statistics', () => {
  const fpsOnly = { players: { P1: { fpsMin: 9, fpsMax: 197 } }, mission: { vehiclesDestroyed: 0 } };
  assert.equal(statisticsPersisted(fpsOnly, 'P1'), false);
  assert.match(persistedVerdict(fpsOnly, 'P1', outcomes, 'this-run', 1)[0].detail, /stamp missing for run this-run/);
});

test('legacy-shaped matching values fail without a telemetry stamp', () => {
  const verdict = persistedVerdict(matching, 'P1', outcomes, 'this-run', 2);
  assert.equal(verdict.length, 1);
  assert.equal(verdict[0].passed, false);
  assert.match(verdict[0].detail, /stamp missing for run this-run/);
});

test('a stamp for another run fails', () => {
  const verdict = persistedVerdict(stamped('other-run', 2), 'P1', outcomes, 'this-run', 2);
  assert.equal(verdict[0].passed, false);
  assert.match(verdict[0].detail, /telemetry stamp run other-run is not this-run/);
});

test('a stamp with fewer segments than uploaded fails', () => {
  const verdict = persistedVerdict(stamped('this-run', 1), 'P1', outcomes, 'this-run', 2);
  assert.equal(verdict[0].passed, false);
  assert.match(verdict[0].detail, /telemetry stamp segments 1 is not uploaded 2/);
});

test('a timeout fails and does not compare values', () => {
  const decision = afterStampWait(false, stamped('this-run', 2), 'this-run', 2, outcomes, 'P1');
  assert.equal(decision.failed, true);
  assert.match(decision.detail, /timed out waiting for telemetry stamp for run this-run with 2 uploaded segments/);
  assert.deepEqual(decision.outcomes, []);
});

test('a matching stamp compares the persisted values', () => {
  assert.equal(persistedVerdict(stamped('this-run', 2), 'P1', outcomes, 'this-run', 2)[0].passed, true);
});

test('parity waits briefly once every producer reported seal done and keeps the 200s fallback otherwise', () => {
  const sealed = 'seal done producer 1 status sealed done ms 120 final ["this-run",1,1,"abc"]';
  const unsealed = 'seal begin producer 2';
  assert.equal(producersSealed([sealed, sealed]), true);
  assert.equal(producersSealed([sealed, unsealed]), false);
  assert.equal(producersSealed([]), false);
  const ready = { count: 2, persisted: stamped('this-run', 2), runId: 'this-run' };
  assert.equal(parityStampReady({ ...ready, stableMs: 9999, allSealed: true }), false);
  assert.equal(parityStampReady({ ...ready, stableMs: 10e3, allSealed: true }), true);
  assert.equal(parityStampReady({ ...ready, stableMs: 10e3, allSealed: false }), false);
  assert.equal(parityStampReady({ ...ready, stableMs: 200e3, allSealed: false }), true);
  assert.equal(parityStampReady({ ...ready, count: 0, stableMs: 200e3, allSealed: true }), false);
  assert.equal(parityStampReady({ ...ready, persisted: stamped('other-run', 2), stableMs: 200e3, allSealed: true }), false);
});
