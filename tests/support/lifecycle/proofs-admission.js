const { lines, order, lifecycleLine } = require('./evidence');
const { refusedDisconnectStore } = require('../../admission/disconnect-store');

function playDuringLoadProof({ text, exited }) {
  const spawned = text.match(/\[LCLOAD\] spawned (\S+) loaded (true|false)/);
  const admitted = lines(text, /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): play admitted /);
  return [
    ['player spawns while persistence is still loading', !!(spawned && spawned[1] !== 'none' && spawned[2] === 'false'), spawned ? spawned[0] : 'no spawn observed before timeout'],
    ['the spawned player was admitted', !!(spawned && admitted.some(line => line.includes(spawned[1]))), admitted.join(' | ') || 'no admission'],
    ['server and HC exit after drain', exited, 'server or HC still running after drain'],
  ];
}

function disconnectBeforeSpawnProof({ firstSpawn, firstDisconnect, admitted, secondDisconnect, saved, restored, playerUid }) {
  return [
    ['first connection spawns', !!(firstSpawn && firstSpawn[1] === playerUid), firstSpawn ? firstSpawn[0] : 'first player did not spawn'],
    ['disconnect after spawn is marked in play', !!(firstDisconnect && firstDisconnect[1] === playerUid && firstDisconnect[2] === 'true'), firstDisconnect ? firstDisconnect[0] : 'no first disconnect'],
    ['the spawned player is saved', !!(saved && Array.isArray(saved.position)), JSON.stringify(saved)],
    ['stored player is admitted again', !!admitted, admitted ? admitted[0] : 'no second admission'],
    ['second connection disconnects before spawn', !!(secondDisconnect && secondDisconnect[1] === playerUid && secondDisconnect[2] === 'false'), secondDisconnect ? secondDisconnect[0] : 'no staging disconnect'],
    ['stored player record is unchanged after staging disconnect', !!(saved && JSON.stringify(saved) === JSON.stringify(restored)), `before ${JSON.stringify(saved)} after ${JSON.stringify(restored)}`],
  ];
}

function joinAfterStopProof({ text, playerUid, firstToken, firstProducer, lateTokens, joins, exited, reconnected, stopAt, lastConnectAt }) {
  const window = order(text, [lifecycleLine(`play refused ${playerUid} `), /\[UKSF\] \(telemetry\) (?:INFO|WARNING|ERROR): seal begin/]);
  const refusedAt = text.search(lifecycleLine(`play refused ${playerUid} `));
  const leftAt = Math.max(-1, ...[...text.matchAll(new RegExp(`\\[LC\\] playerDisconnected server \\S+ ${playerUid} `, 'g'))].map(match => match.index));
  const drainAt = text.search(lifecycleLine('phase drain '));
  const disconnects = lines(text, new RegExp(`\\[LCSTAGE\\] disconnect ${playerUid} `));
  const store = refusedDisconnectStore(text, playerUid);
  const sealLate = lines(text, lifecycleLine('seal late '));
  return [
    ['first connection stores its producer token', !!firstToken, firstToken || 'first token not stored'],
    ['player connects again after stop', !!(reconnected && stopAt >= 0 && lastConnectAt > stopAt), `admitStop at ${stopAt}, last connection at ${lastConnectAt}`],
    ['the late connection is refused play', refusedAt >= 0, 'no play refusal'],
    ['server and HC exit after drain', exited, 'server or HC still running after drain'],
    ['the late connection was in the mission before seal', window.ok, window.at.join(',')],
    ['the late connection never stores a producer token', lateTokens.length === 0, lateTokens.join(' | ')],
    ['only the first connection has a join row', joins.length === 1 && joins[0].fields[0] === firstProducer, JSON.stringify(joins.map(row => row.fields))],
    ['no late seal', sealLate.length === 0, sealLate.join(' | ')],
    ['the refused connection is removed before drain', refusedAt >= 0 && leftAt > refusedAt && drainAt > leftAt, `refused ${refusedAt}, left ${leftAt}, drain ${drainAt}`],
    ['the refused connection was never admitted', disconnects.length === 2 && / admitted true$/.test(disconnects[0]) && / admitted false$/.test(disconnects[1]), disconnects.join(' | ')],
    ['the admitted connection stores on disconnect and the refused one does not', store.ok, store.detail],
  ];
}

function stopBeforeSpawnProof({ spawned, saved, admitted, secondText, restored, playerUid }) {
  return [
    ['first connection spawns', !!(spawned && spawned[1] === playerUid), spawned ? spawned[0] : 'first player did not spawn'],
    ['the spawned player is saved', !!(saved && Array.isArray(saved.position)), JSON.stringify(saved)],
    ['stored player is admitted again', !!admitted, admitted ? admitted[0] : 'no second admission'],
    ['the player never spawned before the stop', !/\[LCSTAGE\] spawned /.test(secondText), lines(secondText, /\[LCSTAGE\] /).join(' | ')],
    ['stored player record is unchanged after a stop during the countdown', !!(saved && JSON.stringify(saved) === JSON.stringify(restored)), `before ${JSON.stringify(saved)} after ${JSON.stringify(restored)}`],
  ];
}

function stopNoStartRespawnProof({ admitted, saved, playerUid }) {
  return [
    ['player is admitted', !!(admitted && admitted.includes(playerUid)), admitted || 'no admission'],
    ['the player is saved without a respawn', !!(saved && Array.isArray(saved.position)), JSON.stringify(saved)],
  ];
}

function loadCancelProof({ label, cancel, drained, nested, exited, offline, text, control, after }) {
  const stopping = lines(text, lifecycleLine('event shutdown_stopping '));
  const submitted = lines(text, lifecycleLine('event shutdown_(?:saving|delivering)'));
  return [
    [`${label}: stop arrives with cargo work queued`, !!(cancel && cancel[1] !== '' && cancel[2] === '1' && cancel[3] === 'false'), cancel ? cancel[0] : 'no cancel probe'],
    [`${label}: cancelled work drains without marking loaded before freeze releases`, !!(drained && drained[1] === String(nested) && drained[2] === '0' && drained[3] === 'false'), drained ? drained[0] : 'no drained probe'],
    [`${label}: server exits`, exited, 'server still running'],
    [`${label}: API record returns to offline`, offline, 'record stayed online'],
    [`${label}: shutdown reports unsaved`, stopping.length === 1 && /event shutdown_stopping unsaved$/.test(stopping[0]), stopping.join(' | ') || 'no shutdown stopping event'],
    [`${label}: no save is submitted`, submitted.length === 0 && !/Shutdown save outcome/.test(text), submitted.join(' | ') || 'shutdown save outcome logged'],
    [`${label}: earlier save is unchanged`, !!(control && after && after.savedAt === control.savedAt && JSON.stringify(after.typeCounts) === JSON.stringify(control.typeCounts)), `before ${control && control.savedAt} after ${after && after.savedAt}`],
  ];
}

function playerTokenProof({ stored, credential, exited }) {
  return [
    ['player token reaches stored', !!stored, stored || 'no stored state in client RPT'],
    ['stored credential exists in the player spool', !!(credential && credential.ok), credential ? credential.detail : 'no credential check'],
    ['server exits after drain', exited, 'server or HC still running after drain'],
  ];
}

function lateDrainTokenProof({ held, storedBeforeDrain, drainStarted, storedAfter, exited, sealed, joins }) {
  return [
    ['token issuance was held before drain', held > 0 && !storedBeforeDrain, `${held} refused requests; stored before drain=${storedBeforeDrain}`],
    ['drain started before token release', drainStarted && !storedBeforeDrain, 'no drain phase'],
    ['admitted client stores token after drain begins', !!storedAfter, storedAfter || 'client did not store token'],
    ['server exits after drain', exited, 'server or HC still running after drain'],
    ['client uploads its sealed segment', sealed, 'no client seal'],
    ['retry retains the original producer without duplicate join', joins.length === 1, JSON.stringify(joins)],
  ];
}

function quickRejoinProof({ first, second, admissions, exited, joins, oldSealed }) {
  return [
    ['original producer stores its token', !!first, first || 'original token not stored'],
    ['rejoined connection stores a new producer token', !!(first && second && first[1] === second[1] && first[2] !== second[2]), `first ${first || 'missing'} second ${second || 'missing'}`],
    ['same UID is admitted twice with different connection identities', admissions >= 2, String(admissions)],
    ['server and HC exit after drain', exited, 'server or HC still running after drain'],
    ['exactly two join rows identify both producers', joins.length === 2, JSON.stringify(joins)],
    ['old producer has a sealed segment', oldSealed, 'old producer missing a sealed segment'],
  ];
}

module.exports = {
  playDuringLoadProof, disconnectBeforeSpawnProof, joinAfterStopProof, stopBeforeSpawnProof,
  stopNoStartRespawnProof, loadCancelProof, playerTokenProof, lateDrainTokenProof, quickRejoinProof,
};
