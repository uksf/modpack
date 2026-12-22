const { disconnectBeforeSpawnProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

const STAGE = /\[LCSTAGE\] disconnect (\S+) in-play (true|false)/;
const RESPAWN = { respawnOnStart: 1, respawnDelay: 180, respawnTemplates: [] };

module.exports = async function scenario(run) {
  const spawned = await awaitSeen(run, 'server', /\[LCSTAGE\] spawned (\S+)/, 240e3);
  await run.disconnect();
  const firstDisconnect = await run.waitLog('server', STAGE, { fromStart: true, timeoutMs: 60e3 });
  const { uid, doc: before } = await stopAndCollect(run, { boxes: 0 });
  const playerUid = spawned.match ? spawned.match[1] : uid;
  const saved = before && before.players && before.players[playerUid];
  await run.relaunch({ mission: RESPAWN });
  const admitted = await awaitSeen(run, 'server', new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${playerUid} `), 240e3);
  await run.disconnect();
  const secondDisconnect = await awaitSeen(run, 'server', STAGE, 90e3);
  const { doc: after } = await stopAndCollect(run, { boxes: 0 });
  assertProof(run, disconnectBeforeSpawnProof({
    firstSpawn: spawned.match, firstDisconnect: firstDisconnect.match, admitted: admitted.match, secondDisconnect: secondDisconnect.match,
    saved, restored: after && after.players && after.players[playerUid], playerUid,
  }));
};
