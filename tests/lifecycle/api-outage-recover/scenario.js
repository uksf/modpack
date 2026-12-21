const { outageRecoverProof } = require('../../support/lifecycle/proofs-shutdown');
const { requestStop, requireCapability, stopAndCollect, savedChecks, persistenceDoc, assertProof, sleep } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'API outage (run.apiOutage)', run.apiOutage);
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  await run.apiOutage.stop();
  await sleep(30e3);
  await run.apiOutage.start();
  const { text, uid } = await stopAndCollect(run, { frames: false });
  const doc = await persistenceDoc(run);
  assertProof(run, outageRecoverProof({ text, doc }));
  assertProof(run, savedChecks({ text, doc, uid, boxes: 50 }));
};
