const { idleShutdownProof } = require('../../support/lifecycle/proofs-shutdown');
const { awaitSeen, serverCommand, serverRow, stopAndCollect, savedChecks, persistenceDoc, logText, assertProof } = require('../../support/lifecycle/scenario-run');
const { lifecycleLine } = require('../../support/lifecycle/evidence');

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  const row = await serverRow(run);
  const res = await fetch(`http://127.0.0.1:${row.apiPort}/server`, { signal: AbortSignal.timeout(5000) });
  const statusBody = res.ok ? await res.text() : '';
  const idleStatus = await serverCommand(run, ['shutdown', 'idle']);
  const refused = await run.waitLog('server', lifecycleLine('shutdown idle refused (\\d+)'), { fromStart: true, timeoutMs: 60e3 });
  run.assert('idle refusal logged before the plain shutdown', Boolean(refused.match), true);
  const idleText = await logText(run, 'server');
  const plainStatus = await serverCommand(run, ['shutdown']);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  assertProof(run, idleShutdownProof({ text, idleText, statusBody, idleStatus, plainStatus, doc }));
  assertProof(run, savedChecks({ text, doc, uid, boxes: 0 }));
};
