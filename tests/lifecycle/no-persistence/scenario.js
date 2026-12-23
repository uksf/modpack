const { noPersistenceProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  const { text, exited } = await stopAndCollect(run, { frames: false });
  assertProof(run, noPersistenceProof({ text, exited }));
};
