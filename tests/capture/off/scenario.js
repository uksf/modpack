const { step, start, waitServer, stopAndRead, fullText, apply } = require('../session');
const { producersFor, failClosed } = require('../evidence');
const { LIVE, sealsWhileOff, settingCheck, startedOff, resultLines, pausedRun } = require('../off-proof');
const { readSavedShutdown } = require('../shutdown-save');
const { playerUid } = require('../../statistics/statistics');

const ROLES = ['server', 'hc:1', 'player'];

async function begin(run) {
  for (const role of ROLES) await step(run, 'offSetting', role, '');
  return start(run, 'captureoff', ROLES);
}

module.exports = async function scenario(run) {
  const cursors = await begin(run);
  const live = await waitServer(run, LIVE, cursors.server, 360e3, 'live pause result');
  run.assert('capture-off: three producers paused, resumed and paused again', Boolean(live[1]), true);
  await run.restart();
  await waitServer(run, /\[LC\] MPEnded server /, cursors.server, 200e3, 'mission end for restart');
  await run.reconnect();
  const restarted = await begin(run);
  await waitServer(run, /\[LCOFF\] \(capture\) INFO: (?:offstart|fail) /, restarted.server, 420e3, 'restarted mission result');
  const { text } = await stopAndRead(run, '');
  const logs = { server: text, hc: await fullText(run, 'hc'), player: await fullText(run, 'player') };
  apply(run, 'capture-off', await readSavedShutdown(run, text, { world: 'Altis', boxes: 0, uid: playerUid(text) }));
  apply(run, 'capture-off', sealsWhileOff(logs));
  const ids = JSON.parse(live[2]).map(String);
  apply(run, 'capture-off', pausedRun(text, producersFor(text, live[1]), ids));
  apply(run, 'capture-off', settingCheck(logs));
  const second = resultLines(text)[1];
  apply(run, 'capture-off', [failClosed('two pause results', resultLines(text).length >= 2, resultLines(text).join(' | ') || 'none')]);
  apply(run, 'capture-off', startedOff(second, runId => producersFor(text, runId), 'restarted mission with the server and the rejoined player'));
};
