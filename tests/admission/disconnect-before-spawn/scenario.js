const { disconnectBeforeSpawnProof } = require('../../support/lifecycle/proofs-admission');
const { stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

const STAGE = /\[LCSTAGE\] disconnect (\S+) in-play (true|false)/;
const RESPAWN = { respawnOnStart: 1, respawnDelay: 180, respawnTemplates: [] };

module.exports = async function scenario(run) {
  const spawned = await run.waitLog('server', /\[LCSTAGE\] spawned (\S+)/, { timeoutMs: 240e3 });
  await run.disconnect();
  const firstDisconnect = await run.waitLog('server', STAGE, { timeoutMs: 60e3 });
  const first = await stopAndCollect(run);
  const before = await persistenceDoc(run);
  const playerUid = spawned.match ? spawned.match[1] : first.uid;
  const saved = before && before.players && before.players[playerUid];
  await run.relaunch({ mission: RESPAWN });
  const admitted = await run.waitLog('server', new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${playerUid} `), { timeoutMs: 240e3 });
  await run.disconnect();
  const secondDisconnect = await run.waitLog('server', STAGE, { timeoutMs: 90e3 });
  await stopAndCollect(run);
  const after = await persistenceDoc(run);
  assertProof(run, disconnectBeforeSpawnProof({
    firstSpawn: spawned.match, firstDisconnect: firstDisconnect.match, admitted: admitted.match, secondDisconnect: secondDisconnect.match,
    saved, restored: after && after.players && after.players[playerUid], playerUid,
  }));
};
