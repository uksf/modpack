const fs = require('fs');
const zlib = require('zlib');
const path = require('path');
const { requireCapability, start, waitServer, stopSaved, fullText, apply } = require('../../capture/session');
const { eventsFrom, failClosed, archiveDir, producersFor } = require('../../capture/evidence');
const { afterStampWait, archiveFailure, segmentsForRun } = require('../parity-check');
const { missionSessionId, waitStamp } = require('../statistics');
const { killRows } = require('../kill-rows');

const EXPECTED = [
  { name: 'direct kills', path: ['kills', 'direct'], value: 3 },
  { name: 'empty truck', path: ['kills', 'emptyVehicles'], value: 1 },
  { name: 'indirect kills', path: ['kills', 'indirect'], value: 0 },
  { name: 'charge kill', path: ['killsByTargetType', 'infantry', 'types', 'O_Soldier_AR_F'], value: 1 },
  { name: 'infantry kills', path: ['killsByTargetType', 'infantry', 'count'], value: 2 },
  { name: 'crewed vehicle kills', path: ['killsByTargetType', 'vehicle', 'count'], value: 1 },
  { name: 'uav vehicle kill', path: ['killsByTargetType', 'vehicle', 'types', 'O_MRAP_02_F'], value: 1 },
  { name: 'uav hellfire kill', path: ['killsByWeapon', 'ace_hellfire_launcher_drone', 'count'], value: 1 },
  { name: 'vehicles destroyed once each', path: ['mission', 'vehiclesDestroyed'], value: 2 },
  { name: 'foot metres', path: ['distanceOnFoot'], value: 80, tolerance: 10 },
  { name: 'vehicle metres', path: ['distanceInVehicle'], value: 160, tolerance: 10 },
  { name: 'fuel litres', path: ['totalFuelLitres'], value: 46, tolerance: 1 },
];

function archivedSegments(store, indexed, runId) {
  const entries = [];
  for (const entry of indexed) {
    const sha = String(entry.sha256 || entry.Sha256 || '');
    const file = store && path.join(store, sha);
    if (!/^[0-9a-f]{64}$/.test(sha) || !fs.existsSync(file)) continue;
    const header = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split(/\r?\n/, 1)[0];
    entries.push({ file, header, sha });
  }
  const selected = segmentsForRun(entries, runId);
  return { indexed: indexed.length, selected: selected.length, foreign: entries.length - selected.length };
}

function uavKillEvidence(text, sessionId, player) {
  const rows = killRows(producersFor(text, sessionId), 'O_MRAP_02_F', 'ace_hellfire_launcher_drone');
  return `killsByWeapon ${JSON.stringify(player && player.killsByWeapon)} rows ${JSON.stringify(rows)}`;
}

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of statistics and telemetrySegments');
  const cursors = await start(run, 'statsparity', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LC\] parityDone server /, cursors.server, 520e3, 'parityDone');
  const { text, uid } = await stopSaved(run);
  const first = name => (eventsFrom(text, name)[0] || '').replace(/^\[|\]$/g, '').split(',').map(part => part.trim());
  for (const [label, name] of [['charge target dead', 'parityCharge'], ['truck dead', 'parityVehicle'], ['uav target dead', 'parityUav']]) {
    apply(run, 'stats-parity', [failClosed(label, first(name)[0] === 'false', eventsFrom(text, name)[0] || 'missing')]);
  }
  const sessionId = missionSessionId(text);
  run.assert('stats-parity: session id is known', Boolean(sessionId), true);
  const logs = [text, await fullText(run, 'hc'), await fullText(run, 'player')];
  const stamp = await waitStamp(run, sessionId, logs);
  const decision = afterStampWait(stamp.ready, stamp.persisted, sessionId, stamp.seen, EXPECTED, uid);
  run.assert('stats-parity: telemetry stamp for this run', decision.failed ? decision.detail : 'ok', 'ok');
  if (decision.failed) return;
  const segments = archivedSegments(archiveDir(text), stamp.indexed, sessionId);
  const archive = archiveFailure(segments, stamp.persisted.mission.telemetrySegments);
  run.assert('stats-parity: archive is exactly the stamped segments of this run', archive || 'ok', 'ok');
  for (const outcome of decision.outcomes) {
    const detail = outcome.name === 'uav hellfire kill' ? `${outcome.detail}; ${uavKillEvidence(text, sessionId, stamp.persisted.players[uid])}` : outcome.detail;
    run.assert(`stats-parity: telemetry: ${outcome.name}`, outcome.passed ? 'ok' : detail, 'ok');
  }
};

module.exports.EXPECTED = EXPECTED;
