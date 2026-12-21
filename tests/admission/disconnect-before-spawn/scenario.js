const { disconnectBeforeSpawnProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, waitCount, stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

const STAGE = /\[LCSTAGE\] disconnect (\S+) in-play (true|false)/;
const RESPAWN = { respawnOnStart: 1, respawnDelay: 180, respawnTemplates: [] };

module.exports = async function scenario(run) {
  const spawned = await awaitSeen(run, 'server', /\[LCSTAGE\] spawned (\S+)/, 240e3);
  await run.disconnect();
  const firstDisconnect = await run.waitLog('server', STAGE, { fromStart: true, timeoutMs: 60e3 });
  const first = await stopAndCollect(run);
  const before = await persistenceDoc(run);
  const playerUid = spawned.match ? spawned.match[1] : first.uid;
  const saved = before && before.players && before.players[playerUid];
  await run.relaunch({ mission: RESPAWN });
  const admissions = await waitCount(run, 'server', new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${playerUid} `), 2, 240e3);
  const admitted = { match: admissions ? [admissions[1]] : null };
  await run.disconnect();
  const staged = await waitCount(run, 'server', STAGE, 2, 90e3);
  const secondDisconnect = { match: staged && staged[1] ? staged[1].match(STAGE) : null };
  await stopAndCollect(run);
  const after = await persistenceDoc(run);
  assertProof(run, disconnectBeforeSpawnProof({
    firstSpawn: spawned.match, firstDisconnect: firstDisconnect.match, admitted: admitted.match, secondDisconnect: secondDisconnect.match,
    saved, restored: after && after.players && after.players[playerUid], playerUid,
  }));
};
