const { idleShutdownProof } = require('../../support/lifecycle/proofs-shutdown');
const { serverCommand, serverRow, stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  const row = await serverRow(run);
  const res = await fetch(`http://127.0.0.1:${row.apiPort}/server`, { signal: AbortSignal.timeout(5000) });
  const statusBody = res.ok ? await res.text() : '';
  const idleStatus = await serverCommand(run, ['shutdown', 'idle']);
  const refused = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): shutdown idle refused (\d+)/, { timeoutMs: 60e3 });
  run.assert('idle refusal logged before the plain shutdown', Boolean(refused.match), true);
  const plainStatus = await serverCommand(run, ['shutdown']);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  assertProof(run, idleShutdownProof({ text, statusBody, idleStatus, plainStatus, doc }));
  run.assert('API stored the player', Boolean(doc && doc.players[uid]), true);
};
