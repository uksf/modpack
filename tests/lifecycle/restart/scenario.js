const { restartProof, framesOk } = require('../../support/lifecycle/proofs-shutdown');
const { serverCommand, stopAndCollect, waitLifecycle, waitCount, persistenceDoc, logText, assertProof } = require('../../support/lifecycle/scenario-run');
const { OPEN, RESTARTED } = require('../../lifecycle/lifecycle-report');

module.exports = async function scenario(run) {
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  const before = await waitLifecycle(run, OPEN, 120e3);
  run.assert('restart command accepted', await serverCommand(run, ['restart']), 200);
  const ended = await run.waitLog('server', /\[LC\] MPEnded server /, { timeoutMs: 200e3 });
  run.assert('mission ended for restart', Boolean(ended.match), true);
  run.assert('server frame time stays under 1000 ms during the restart save', framesOk(await logText(run, 'server'), 0), true);
  await run.reconnect();
  const loads = await waitCount(run, 'server', /\[LC\] loaded server [^\r\n]*/, 2, 300e3);
  const helipads = await waitCount(run, 'server', /\[LC\] helipads server [^\r\n]*/, 2, 60e3);
  const markers = await waitCount(run, 'server', /\[LC\] markers server [^\r\n]*/, 2, 60e3);
  const rejoined = await waitCount(run, 'server', /\[LC\] remoteReady server \S+ client/, 2, 300e3);
  run.assert('player rejoins after restart', Boolean(rejoined), true);
  const after = await waitLifecycle(run, { ...RESTARTED, otherRun: before.row ? before.row.run : 'none' }, 120e3);
  const restartSave = await persistenceDoc(run);
  const { text, uid } = await stopAndCollect(run);
  const doc = await persistenceDoc(run);
  assertProof(run, restartProof({ text, doc, before: before.row, after: after.row, playerUid: uid, loads, helipads, markers }));
  run.assert('API stores the marker with named fields after the restart save', ((restartSave && restartSave.markerTexts) || []).includes('LC Marker'), true);
  run.assert('API stored 50 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F, 50);
};
