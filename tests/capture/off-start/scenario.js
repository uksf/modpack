const { requireCapability, step, start, waitServer, stopAndRead, fullText, apply } = require('../session');
const { producersFor } = require('../evidence');
const { sealsWhileOff, startedOff, resultLines } = require('../off-proof');
const { readSavedShutdown } = require('../shutdown-save');
const { playerUid } = require('../../statistics/statistics');

const ROLES = ['server', 'hc:1', 'player'];

module.exports = async function scenario(run) {
  requireCapability(run, 'missionSetting', 'mission cba_settings fixture forcing uksf_telemetry_enabled false from mission start');
  for (const role of ROLES) await step(run, 'offSetting', role, '');
  const cursors = await start(run, 'captureoff', ROLES);
  await waitServer(run, /\[LCOFF\] \(capture\) INFO: (?:offstart|done|fail) /, cursors.server, 300e3, 'started-off result');
  const { text } = await stopAndRead(run, '');
  const logs = { server: text, hc: await fullText(run, 'hc'), player: await fullText(run, 'player') };
  apply(run, 'capture-off-start', await readSavedShutdown(run, text, { world: 'Altis', boxes: 0, uid: playerUid(text) }));
  apply(run, 'capture-off-start', sealsWhileOff(logs));
  apply(run, 'capture-off-start', startedOff(resultLines(text)[0], runId => producersFor(text, runId), 'mission'));
};
