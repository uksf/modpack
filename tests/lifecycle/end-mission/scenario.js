const { endMissionProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, serverCommand, stopAndCollect, waitLifecycle, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');
const { END } = require('../../lifecycle/lifecycle-report');

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('endMission command accepted', await serverCommand(run, ['endMission']), 200);
  const ended = await run.waitLog('server', /\[LC\] MPEnded server /, { fromStart: true, timeoutMs: 200e3 });
  run.assert('mission ended', Boolean(ended.match), true);
  const reported = await waitLifecycle(run, END, 120e3);
  const doc = await persistenceDoc(run);
  const { text, exited } = await stopAndCollect(run, { frames: false });
  assertProof(run, endMissionProof({ text, doc, row: reported.row, exited, stopStatus: 200 }));
};
