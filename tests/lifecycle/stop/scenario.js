const { stopProof } = require('../../support/lifecycle/proofs-shutdown');
const { stopAndCollect, watchLifecycle, persistenceDoc, missionSession, hcUids, assertProof } = require('../../support/lifecycle/scenario-run');
const { SHUTDOWN } = require('../../lifecycle/lifecycle-report');

module.exports = async function scenario(run) {
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  const reportedLater = watchLifecycle(run, SHUTDOWN);
  const { text, uid } = await stopAndCollect(run, { frames: false });
  const reported = await reportedLater();
  const doc = await persistenceDoc(run);
  const session = await missionSession(run, text);
  assertProof(run, stopProof({ text, doc, session, row: reported.row, playerUid: uid, hcUids: hcUids(text) }));
};
