const { openProof } = require('../../support/lifecycle/proofs-persistence');
const { requireCapability, awaitSeen, requestStop, stopAndCollect, logText, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'save proxy in stub mode (run.proxy)', run.proxy);
  await run.proxy.mode('stub');
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  const kicked = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): kick /, { fromStart: true, timeoutMs: 180e3 });
  run.assert('player kick logged', Boolean(kicked.match), true);
  const hcStillRunning = await run.proxy.roleAlive('hc');
  const { text } = await stopAndCollect(run, { frames: false });
  const clientText = await logText(run, 'player');
  const receipt = await run.proxy.lastReceipt();
  assertProof(run, openProof({ text, clientText, outcome: 'unconfirmed', receipt, hcStillRunning, hcCount: 1 }));
};
