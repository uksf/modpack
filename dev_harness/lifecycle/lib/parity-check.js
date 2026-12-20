const { expect } = require('./parity-compare');

function applyStatisticsMode(extraEnv, scenario) {
  if (Object.hasOwn(scenario, 'telemetryStatistics')) extraEnv.Telemetry__Statistics = scenario.telemetryStatistics ? 'true' : 'false';
  else delete extraEnv.Telemetry__Statistics;
  return extraEnv;
}

function segmentRun(headerLine) {
  const fields = String(headerLine).split('\t');
  return fields[0] === 'H' && fields.length >= 5 ? fields[1] : '';
}

function segmentsForRun(entries, runId) {
  return entries.filter(entry => segmentRun(entry.header) === runId);
}

function statisticsPersisted(document, uid) {
  const player = document?.players?.[uid];
  return !!player && !!player.kills && typeof player.distanceOnFoot === 'number';
}

function stampFailure(document, runId, uploaded) {
  const mission = document?.mission;
  if (!mission || !Object.hasOwn(mission, 'telemetryRun') || !Object.hasOwn(mission, 'telemetrySegments')) {
    return `telemetry stamp missing for run ${runId}`;
  }
  if (mission.telemetryRun !== runId) return `telemetry stamp run ${mission.telemetryRun} is not ${runId}`;
  if (mission.telemetrySegments !== uploaded) return `telemetry stamp segments ${mission.telemetrySegments} is not uploaded ${uploaded}`;
  return '';
}

function archiveFailure(segments, stamped) {
  if (segments.foreign !== 0) return `archive has ${segments.foreign} segments from another run`;
  if (segments.indexed !== stamped) return `archive index has ${segments.indexed} segments, stamp has ${stamped}`;
  if (segments.selected !== stamped) return `archive has ${segments.selected} readable segments, stamp has ${stamped}`;
  return '';
}

function persistedVerdict(persisted, uid, outcomes, runId, uploaded) {
  const stamp = stampFailure(persisted, runId, uploaded);
  if (stamp) return [{ name: 'telemetry stamp', passed: false, detail: stamp }];
  return expect(persisted, uid, outcomes);
}

function afterStampWait(ready, document, runId, uploaded, outcomes, uid) {
  if (!ready) {
    return {
      failed: true,
      detail: `timed out waiting for telemetry stamp for run ${runId} with ${uploaded} uploaded segments: ${stampFailure(document, runId, uploaded)}`,
      outcomes: [],
    };
  }
  return { failed: false, detail: '', outcomes: persistedVerdict(document, uid, outcomes, runId, uploaded) };
}

function producersSealed(texts) {
  return texts.length > 0 && texts.every(text => /seal done producer \S+ status sealed done\b/.test(String(text || '')));
}

function parityStampReady({ count, stableMs, persisted, runId, allSealed }) {
  if (count <= 0) return false;
  if (stampFailure(persisted, runId, count)) return false;
  return allSealed ? stableMs >= 10e3 : stableMs >= 200e3;
}

module.exports = {
  applyStatisticsMode,
  segmentRun,
  segmentsForRun,
  statisticsPersisted,
  stampFailure,
  archiveFailure,
  persistedVerdict,
  afterStampWait,
  producersSealed,
  parityStampReady,
};
