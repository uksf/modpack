const { stopBeforeSpawnProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, waitCount, stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

const RESPAWN = { respawnOnStart: 1, respawnDelay: 180, respawnTemplates: [] };

module.exports = async function scenario(run) {
  const spawned = await awaitSeen(run, 'server', /\[LCSTAGE\] spawned (\S+)/, 240e3);
  const first = await stopAndCollect(run);
  const before = await persistenceDoc(run);
  const playerUid = spawned.match ? spawned.match[1] : first.uid;
  const saved = before && before.players && before.players[playerUid];
  await run.relaunch({ mission: RESPAWN });
  const admissions = await waitCount(run, 'server', new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${playerUid} `), 2, 240e3);
  const admitted = { match: admissions ? [admissions[1]] : null };
  const second = await stopAndCollect(run);
  const after = await persistenceDoc(run);
  assertProof(run, stopBeforeSpawnProof({ spawned: spawned.match, saved, admitted: admitted.match, secondText: second.text, restored: after && after.players && after.players[playerUid], playerUid }));
};
