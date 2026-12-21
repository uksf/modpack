const { eventsFrom, failClosed, exact } = require('../capture/evidence');
const { parseSqf } = require('../capture/sqf');

function statsProof(text, stats, playerUid) {
  const done = eventsFrom(text, 'statsDone')[0] ?? null;
  const pairs = [
    failClosed('statistics script completed', done !== null, `fired ${eventsFrom(text, 'fired')[0] || ''} medical ${eventsFrom(text, 'medical')[0] || ''} owners ${eventsFrom(text, 'aiOwners')[0] || ''}`),
  ];
  if (done === null) return pairs;
  const parsed = parseSqf(done);
  const shots = parsed[1];
  const statsAt = text.search(/\[LC\] statsDone/);
  const endedAt = text.search(/Sending mission_ended/);
  pairs.push(failClosed('last shots happen before mission_ended', statsAt >= 0 && endedAt > statsAt, `${statsAt},${endedAt}`));
  const combat = (stats && stats.combat && stats.combat.types) || {};
  const lifecycle = (stats && stats.lifecycle && stats.lifecycle.types) || {};
  for (const type of ['shot', 'hit', 'kill', 'combatDamage']) {
    pairs.push(failClosed(`combat ${type} events stored`, combat[type] > 0, JSON.stringify(combat)));
  }
  for (const type of ['unconscious', 'cardiacArrest', 'coma', 'explosivePlaced']) {
    pairs.push(failClosed(`lifecycle ${type} events stored`, lifecycle[type] > 0, JSON.stringify(lifecycle)));
  }
  const player = stats && stats.players && stats.players[playerUid];
  pairs.push(failClosed('player mission stats aggregated', !!player, Object.keys((stats && stats.players) || {}).join(',')));
  if (!player) return pairs;
  pairs.push(exact(`total shots equal the ${shots} the client fired`, player.totalShots, shots));
  const owners = (eventsFrom(text, 'aiOwners')[0] || '').match(/^(\d+) (\d+) hc=\[(\d+)\]$/);
  pairs.push(failClosed('second AI was owned by the HC when fired on', !!(owners && owners[2] === owners[3] && owners[1] !== owners[3]), eventsFrom(text, 'aiOwners')[0] || 'missing'));
  pairs.push(exact('both AI died', eventsFrom(text, 'fired')[0] || '', '[false,false]'));
  pairs.push(failClosed('hits recorded on infantry and the tank', (player.hitsByTargetType.infantry ?? 0) >= 2 && (player.hitsByTargetType.vehicle ?? 0) >= 1, JSON.stringify(player.hitsByTargetType)));
  pairs.push(failClosed('both AI kills credited, including the HC-owned AI', (player.kills.direct + player.kills.indirect) === 2, JSON.stringify(player.kills)));
  pairs.push(failClosed('explosive placements counted', player.explosivesPlaced >= 1, String(player.explosivesPlaced)));
  pairs.push(failClosed('wounds counted', player.timesWounded >= 1, JSON.stringify(player.woundsByBodyPart)));
  pairs.push(failClosed('unconscious, cardiac arrest and coma counted', player.timesUnconscious >= 1 && player.timesInCardiacArrest >= 1 && player.timesInComa >= 1, `${player.timesUnconscious}/${player.timesInCardiacArrest}/${player.timesInComa}`));
  pairs.push(failClosed('distance on foot and in vehicle sampled', player.distanceOnFoot > 50 && player.distanceInVehicle > 200, `${player.distanceOnFoot} / ${player.distanceInVehicle}`));
  pairs.push(failClosed('fuel use sampled', player.totalFuelLitres > 0, String(player.totalFuelLitres)));
  pairs.push(failClosed('vehicle damage dealt recorded', player.totalDamageDealt > 0, String(player.totalDamageDealt)));
  return pairs;
}

function uavStats(stats, playerUid) {
  const player = stats && stats.players && stats.players[playerUid];
  return [
    failClosed('player mission stats aggregated', !!player, Object.keys((stats && stats.players) || {}).join(',')),
    exact('both Hellfire shots credited to the gunner', player ? player.totalShots : null, 2),
  ];
}

module.exports = { statsProof, uavStats };
