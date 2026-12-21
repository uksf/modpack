const { stopBeforeSpawnProof } = require('../../support/lifecycle/proofs-admission');
const { requireCapability, stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'relaunch with a 180 s respawn delay (run.relaunchWith)', run.relaunchWith);
  const spawned = await run.waitLog('server', /\[LCSTAGE\] spawned (\S+)/, { timeoutMs: 240e3 });
  const first = await stopAndCollect(run);
  const before = await persistenceDoc(run);
  const playerUid = spawned.match ? spawned.match[1] : first.uid;
  const saved = before && before.players && before.players[playerUid];
  await run.relaunchWith({ mission: { respawnDelay: 180 } });
  const admitted = await run.waitLog('server', new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${playerUid} `), { timeoutMs: 240e3 });
  const second = await stopAndCollect(run);
  const after = await persistenceDoc(run);
  assertProof(run, stopBeforeSpawnProof({ spawned: spawned.match, saved, admitted: admitted.match, secondText: second.text, restored: after && after.players && after.players[playerUid], playerUid }));
};
