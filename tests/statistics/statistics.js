const PLAYER_STAT_FIELDS = ['totalShots', 'totalHits', 'ballisticShots', 'ballisticHits', 'explosiveShots', 'explosiveHits', 'kills',
  'killsByTargetType', 'hitsByTargetType', 'totalDamageDealt', 'timesWounded', 'woundsByBodyPart',
  'distanceOnFoot', 'distanceInVehicle', 'totalFuelLitres', 'explosivesPlaced', 'fpsMin',
  'timesUnconscious', 'timesInCardiacArrest', 'timesInComa'];

function eventSummary(events) {
  const types = {};
  const samples = {};
  for (const event of events) {
    const type = String(event.type);
    types[type] = (types[type] || 0) + 1;
    samples[type] = event;
  }
  return { types, samples };
}

function summarise({ combat, lifecycle, players }) {
  const events = buckets => buckets.flatMap(bucket => bucket.events || []);
  const byUid = {};
  for (const doc of players) {
    byUid[doc.playerUid] = Object.fromEntries(PLAYER_STAT_FIELDS.map(key => [key, doc[key] === undefined ? null : doc[key]]));
  }
  return { combat: eventSummary(events(combat)), lifecycle: eventSummary(events(lifecycle)), players: byUid };
}

async function readStatistics(run, sessionId) {
  const filter = { missionSessionId: sessionId };
  return summarise({
    combat: await run.find('missionStatsEventsCombat', filter),
    lifecycle: await run.find('missionStatsEventsLifecycle', filter),
    players: await run.find('playerMissionStats', filter),
  });
}

async function waitPlayerStats(run, sessionId, uid, timeoutMs = 60e3) {
  const deadline = Date.now() + timeoutMs;
  let stats = await readStatistics(run, sessionId);
  while (!stats.players[uid] && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 500));
    stats = await readStatistics(run, sessionId);
  }
  return stats;
}

function missionSessionId(text) {
  const hit = String(text || '').match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : '';
}

function playerUid(text) {
  const hit = String(text || '').match(/\[LC\] remoteReady server \S+ client (\d{17}) /);
  return hit ? hit[1] : '';
}

module.exports = { PLAYER_STAT_FIELDS, eventSummary, summarise, readStatistics, waitPlayerStats, missionSessionId, playerUid };
