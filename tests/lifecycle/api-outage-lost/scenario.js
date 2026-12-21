const { outageLostProof } = require('../../support/lifecycle/proofs-shutdown');
const { requestStop, requireCapability, stopAndCollect, savedChecks, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'API outage (run.apiOutage)', run.apiOutage);
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  await run.apiOutage.stop();
  const outcome = await run.waitLog('server', /Shutdown save outcome: (\w+)/, { timeoutMs: 200e3 });
  run.assert('save outcome logged while the API is down', Boolean(outcome.match), true);
  const { text, exited } = await stopAndCollect(run, { frames: false });
  await run.apiOutage.start();
  const doc = await persistenceDoc(run);
  assertProof(run, outageLostProof({ text, doc, serverGone: exited }));
  assertProof(run, savedChecks({ text, doc, saved: false }));
};
