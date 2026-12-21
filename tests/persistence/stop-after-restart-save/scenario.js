const { stopAfterRestartProof } = require('../../support/lifecycle/proofs-persistence');
const { awaitSeen, serverCommand, requestStop, stopAndCollect, watchLifecycle, persistenceDoc, logText, assertProof } = require('../../support/lifecycle/scenario-run');
const { RESTART_SAVE } = require('../../lifecycle/lifecycle-report');

module.exports = async function scenario(run) {
  await run.proxy.hold('save');
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('restart command accepted', await serverCommand(run, ['restart']), 200);
  const submitted = await run.waitLog('server', /API persistence save: /, { fromStart: true, timeoutMs: 200e3 });
  run.assert('restart save submitted', Boolean(submitted.match), true);
  const held = await run.proxy.waitHeld(1, 60e3);
  run.assert('one save held at the API boundary', held.filter(item => item.save).length, 1);
  run.assert('website stop accepted', await requestStop(run), 200);
  const accepted = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): request shutdown /, { fromStart: true, timeoutMs: 60e3 });
  run.assert('shutdown request logged while the save is held', Boolean(accepted.match), true);
  const reportedLater = watchLifecycle(run, RESTART_SAVE);
  await run.proxy.release();
  const { text, uid } = await stopAndCollect(run);
  const reported = await reportedLater();
  const clientText = await logText(run, 'player');
  const doc = await persistenceDoc(run);
  assertProof(run, stopAfterRestartProof({ text, clientText, row: reported.row, doc, playerUid: uid }));
};
