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

function persistedVerdict(persisted, uid, outcomes) {
  if (!statisticsPersisted(persisted, uid)) {
    return [{ name: 'telemetry statistics were persisted for this run', passed: false, detail: 'telemetry statistics were not persisted for this run' }];
  }
  return expect(persisted, uid, outcomes);
}

module.exports = { applyStatisticsMode, segmentRun, segmentsForRun, statisticsPersisted, persistedVerdict };
