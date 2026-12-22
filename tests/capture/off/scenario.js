const { start, waitServer, stopAndRead, fullText, apply } = require('../session');
const { producersFor, failClosed } = require('../evidence');
const { LIVE, sealsWhileOff, settingCheck, startedOff, resultLines, pausedRun } = require('../off-proof');
const { readSavedShutdown } = require('../shutdown-save');
const { playerUid } = require('../../statistics/statistics');

const ROLES = ['server', 'hc:1', 'player'];

async function stopWhileOff(run, prefix) {
  const { text } = await stopAndRead(run, '');
  const logs = { server: text, hc: await fullText(run, 'hc'), player: await fullText(run, 'player') };
  apply(run, prefix, await readSavedShutdown(run, text, { world: 'Altis', boxes: 0, uid: playerUid(text) }));
  apply(run, prefix, sealsWhileOff(logs));
  return logs;
}

module.exports = async function scenario(run) {
  const cursors = await start(run, 'captureoff', ROLES);
  const live = await waitServer(run, LIVE, cursors.server, 360e3, 'live pause result');
  run.assert('capture-off: three producers paused, resumed and paused again', live[1] ? 'ok' : live[0], 'ok');
  if (!live[1]) return;
  const paused = await stopWhileOff(run, 'capture-off: paused mission');
  const ids = JSON.parse(live[2]).map(String);
  apply(run, 'capture-off', pausedRun(paused.server, producersFor(paused.server, live[1]), ids));
  apply(run, 'capture-off', settingCheck(paused));

  await run.relaunch();
  const relaunched = await start(run, 'captureoff', ROLES);
  await waitServer(run, /\[LCOFF\] \(capture\) INFO: (?:offstart|done|fail) /, relaunched.server, 420e3, 'relaunched mission result');
  const off = await stopWhileOff(run, 'capture-off: relaunched mission');
  const results = resultLines(off.server);
  apply(run, 'capture-off', [failClosed('one result from the relaunched mission', results.length === 1, results.join(' | ') || 'none')]);
  apply(run, 'capture-off', startedOff(results[0], runId => producersFor(off.server, runId), 'relaunched mission with the server, HC and rejoined player'));
  const resumed = Object.entries(off).filter(([, text]) => /capture resumed/.test(text)).map(([role]) => role);
  run.assert('capture-off: no producer resumed after the relaunch', resumed.join(',') || 'none', 'none');
};
