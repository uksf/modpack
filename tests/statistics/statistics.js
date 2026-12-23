const { parityStampReady, producersSealed, stampFailure } = require('./parity-check');

async function statisticsDocuments(run, sessionId) {
  const filter = { missionSessionId: sessionId };
  const missions = await run.find('missionStats', filter);
  const players = {};
  for (const doc of await run.find('playerMissionStats', filter)) players[doc.playerUid] = doc;
  return { players, mission: missions[0] || { vehiclesDestroyed: 0 } };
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

async function telemetryStats(run, sessionId, logs) {
  const stamp = await waitStamp(run, sessionId, logs);
  run.assert('telemetry statistics stamped for this run', stamp.ready ? 'ok' : stampFailure(stamp.persisted, sessionId, stamp.seen) || 'segments still arriving', 'ok');
  return stamp.persisted;
}

function missionSessionId(text) {
  const hit = String(text || '').match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : '';
}

function playerUid(text) {
  const hit = String(text || '').match(/\[LC\] remoteReady server \S+ client (\d{17}) /);
  return hit ? hit[1] : '';
}

module.exports = { waitStamp, telemetryStats, missionSessionId, playerUid };
