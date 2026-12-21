const { stopAfterRestartProof } = require('../../support/lifecycle/proofs-persistence');
const { requireCapability, serverCommand, requestStop, stopAndCollect, watchLifecycle, persistenceDoc, logText, assertProof } = require('../../support/lifecycle/scenario-run');
const { RESTART_SAVE } = require('../../lifecycle/lifecycle-report');

module.exports = async function scenario(run) {
  requireCapability(run, 'save proxy that holds and releases the save (run.proxy)', run.proxy);
  await run.proxy.mode('hold-save');
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('restart command accepted', await serverCommand(run, ['restart']), 200);
  const submitted = await run.waitLog('server', /API persistence save: /, { timeoutMs: 200e3 });
  run.assert('restart save submitted', Boolean(submitted.match), true);
  run.assert('one save held at the API boundary', await run.proxy.heldSaves(60e3), 1);
  run.assert('website stop accepted', await requestStop(run), 200);
  const accepted = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): request shutdown /, { timeoutMs: 60e3 });
  run.assert('shutdown request logged while the save is held', Boolean(accepted.match), true);
  const reportedLater = watchLifecycle(run, RESTART_SAVE);
  await run.proxy.releaseSave();
  const { text, uid } = await stopAndCollect(run);
  const reported = await reportedLater();
  const clientText = await logText(run, 'player');
  const doc = await persistenceDoc(run);
  assertProof(run, stopAfterRestartProof({ text, clientText, row: reported.row, doc, playerUid: uid }));
};
