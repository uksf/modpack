const { stopBeforeSpawnProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

const RESPAWN = { respawnOnStart: 1, respawnDelay: 180, respawnTemplates: [] };

module.exports = async function scenario(run) {
  const spawned = await awaitSeen(run, 'server', /\[LCSTAGE\] spawned (\S+)/, 240e3);
  const { uid, doc: before } = await stopAndCollect(run, { boxes: 0 });
  const playerUid = spawned.match ? spawned.match[1] : uid;
  const saved = before && before.players && before.players[playerUid];
  await run.relaunch({ mission: RESPAWN });
  const admitted = await awaitSeen(run, 'server', new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${playerUid} `), 240e3);
  const { text: secondText, doc: after } = await stopAndCollect(run, { boxes: 0 });
  assertProof(run, stopBeforeSpawnProof({ spawned: spawned.match, saved, admitted: admitted.match, secondText, restored: after && after.players && after.players[playerUid], playerUid }));
};
