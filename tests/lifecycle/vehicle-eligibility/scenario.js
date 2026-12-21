const { vehicleProof } = require('../../support/lifecycle/proofs-shutdown');
const { stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const placed = await run.waitLog('server', /\[LC\] vehicles server \S+ (\S+) (\w+) (\d+)/, { timeoutMs: 240e3 });
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  assertProof(run, vehicleProof({ text, doc, playerUid: uid, placed: placed.match }));
  run.assert('API stored 5 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F, 5);
};
