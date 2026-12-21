const { latePlayerProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, stopAndCollect, savedChecks, persistenceDoc, logText, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  const playerText = await logText(run, 'player');
  assertProof(run, latePlayerProof({ text, playerText, doc }));
  assertProof(run, savedChecks({ text, doc, uid, boxes: 20 }));
};
