const fs = require('fs');
const zlib = require('zlib');
const path = require('path');
const { requireCapability, start, waitServer, stopAndRead, fullText, apply } = require('../../capture/session');
const { eventsFrom, failClosed, archiveDir, producersFor } = require('../../capture/evidence');
const { readSavedShutdown } = require('../../capture/shutdown-save');
const { afterStampWait, archiveFailure, parityStampReady, producersSealed, segmentsForRun } = require('../parity-check');
const { missionSessionId, playerUid } = require('../statistics');
const { killRows } = require('../kill-rows');

const EXPECTED = [
  { name: 'direct kills', path: ['kills', 'direct'], value: 3 },
  { name: 'indirect kills', path: ['kills', 'indirect'], value: 0 },
  { name: 'charge kill', path: ['killsByTargetType', 'infantry', 'types', 'O_Soldier_AR_F'], value: 1 },
  { name: 'infantry kills', path: ['killsByTargetType', 'infantry', 'count'], value: 1 },
  { name: 'truck kill', path: ['killsByTargetType', 'vehicle', 'types', 'O_Truck_02_transport_F'], value: 1 },
  { name: 'uav tank kill', path: ['killsByTargetType', 'vehicle', 'types', 'O_MBT_02_cannon_F'], value: 1 },
  { name: 'uav hellfire kill', path: ['killsByWeapon', 'ace_hellfire_launcher_drone', 'count'], value: 1 },
  { name: 'vehicles destroyed once each', path: ['mission', 'vehiclesDestroyed'], value: 2 },
  { name: 'foot metres', path: ['distanceOnFoot'], value: 80, tolerance: 10 },
  { name: 'vehicle metres', path: ['distanceInVehicle'], value: 160, tolerance: 10 },
  { name: 'fuel litres', path: ['totalFuelLitres'], value: 46, tolerance: 1 },
];

async function statisticsDocuments(run, sessionId) {
  const filter = { missionSessionId: sessionId };
  const players = {};
  for (const doc of await run.find('playerMissionStats', filter)) players[doc.playerUid] = doc;
  const missions = await run.find('missionStats', filter);
  return { players, mission: missions[0] || { vehiclesDestroyed: 0 } };
}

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
  const rows = killRows(producersFor(text, sessionId), 'O_MBT_02_cannon_F', 'ace_hellfire_launcher_drone');
  return `killsByWeapon ${JSON.stringify(player && player.killsByWeapon)} rows ${JSON.stringify(rows)}`;
}

async function waitStamp(run, sessionId, logs) {
  const deadline = Date.now() + 600e3;
  let seen = -1;
  let stableAt = Date.now();
  let persisted = null;
  let indexed = [];
  while (Date.now() < deadline) {
    indexed = await run.find('telemetrySegments', { runId: sessionId });
    if (indexed.length !== seen) {
      seen = indexed.length;
      stableAt = Date.now();
    }
    persisted = await statisticsDocuments(run, sessionId);
    const ready = parityStampReady({ count: seen, stableMs: Date.now() - stableAt, persisted, runId: sessionId, allSealed: producersSealed(logs) });
    if (ready) return { ready, persisted, indexed, seen };
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  return { ready: false, persisted, indexed, seen };
}

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of statistics and telemetrySegments');
  const cursors = await start(run, 'statsparity', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LC\] parityDone server /, cursors.server, 520e3, 'parityDone');
  const { text } = await stopAndRead(run, '');
  const first = name => (eventsFrom(text, name)[0] || '').replace(/^\[|\]$/g, '').split(',').map(part => part.trim());
  for (const [label, name] of [['charge target dead', 'parityCharge'], ['truck dead', 'parityVehicle'], ['uav target dead', 'parityUav']]) {
    apply(run, 'stats-parity', [failClosed(label, first(name)[0] === 'false', eventsFrom(text, name)[0] || 'missing')]);
  }
  const uid = playerUid(text);
  apply(run, 'stats-parity', await readSavedShutdown(run, text, { world: 'VR', boxes: 0, uid }));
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
