const { outageLostProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, savedChecks, persistenceDoc, recordOffline, assertProof } = require('../../support/lifecycle/scenario-run');
const { playerUid } = require('../../support/lifecycle/evidence');

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  const stopping = run.stop();
  await run.waitLog('server', /request shutdown /, { fromStart: true, timeoutMs: 60e3 });
  await run.pauseApi();
  const outcome = await run.waitLog('server', /Shutdown save outcome: (\w+)/, { fromStart: true, timeoutMs: 200e3 });
  run.assert('save outcome logged while the API is down', Boolean(outcome.match), true);
  const stopped = await stopping;
  await run.resumeApi();
  const text = stopped.serverLog || '';
  const exited = stopped.survivors.length === 0 && stopped.failures.length === 0;
  run.assert('graceful stop has no survivors or failures', exited ? true : JSON.stringify({ survivors: stopped.survivors, failures: stopped.failures }), true);
  run.assert('API record returns to offline', await recordOffline(run, 90e3), true);
  const doc = await persistenceDoc(run);
  assertProof(run, outageLostProof({ text, doc, serverGone: exited }));
  assertProof(run, savedChecks({ text, doc, uid: playerUid(text), saved: false }));
};
