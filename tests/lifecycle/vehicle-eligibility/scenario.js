const { vehicleProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, stopAndCollect, savedChecks, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const placed = await awaitSeen(run, 'server', /\[LC\] vehicles server \S+ (\S+) (\w+) (\d+)/, 240e3);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  assertProof(run, vehicleProof({ text, doc, playerUid: uid, placed: placed.match }));
  assertProof(run, savedChecks({ text, doc, uid, boxes: 5 }));
};
