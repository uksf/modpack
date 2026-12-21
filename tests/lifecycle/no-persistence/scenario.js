const { noPersistenceProof } = require('../../support/lifecycle/proofs-shutdown');
const { requireCapability, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'mission fixture without a persistence key (mission.persistenceKey "")', run.fixture && run.fixture.noPersistenceKey);
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  const { text, exited } = await stopAndCollect(run, { frames: false });
  assertProof(run, noPersistenceProof({ text, exited }));
};
