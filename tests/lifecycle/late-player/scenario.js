const { latePlayerProof } = require('../../support/lifecycle/proofs-shutdown');
const { stopAndCollect, persistenceDoc, logText, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  const playerText = await logText(run, 'player');
  assertProof(run, latePlayerProof({ text, playerText, doc }));
  run.assert('API stored the player', Boolean(doc && doc.players[uid]), true);
};
