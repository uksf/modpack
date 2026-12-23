const { stopDuringRestartProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, serverCommand, requestStop, stopAndCollect, savedChecks, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('restart command accepted', await serverCommand(run, ['restart']), 200);
  const capture = await run.waitLog('server', /Shutdown save capture started/, { fromStart: true, timeoutMs: 60e3 });
  run.assert('restart capture started', Boolean(capture.match), true);
  run.assert('first website stop accepted', await requestStop(run), 200);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  assertProof(run, stopDuringRestartProof({ text, doc }));
  assertProof(run, savedChecks({ text, doc, uid, boxes: 40 }));
};
