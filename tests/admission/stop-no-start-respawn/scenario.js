const { stopNoStartRespawnProof } = require('../../support/lifecycle/proofs-admission');
const { stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const admitted = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): play admitted (\d{17}) [^\r\n]*/, { timeoutMs: 240e3 });
  const { uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  const saved = doc && doc.players && doc.players[uid];
  assertProof(run, stopNoStartRespawnProof({ admitted: admitted.match && admitted.match[0], saved, playerUid: uid }));
  run.assert('API stored 0 boxes', doc && (doc.typeCounts.Box_NATO_Ammo_F || 0), 0);
};
