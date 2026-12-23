const { requireCapability, start, waitServer, stopSaved, fullText, apply } = require('../../capture/session');
const { uavStats } = require('../stats-proof');
const { telemetryStats, missionSessionId } = require('../statistics');

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of the statistics collections');
  const cursors = await start(run, 'uavstats', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LC\] uavDone /, cursors.server, 300e3, 'uavDone');
  const { text, uid } = await stopSaved(run);
  const sessionId = missionSessionId(text);
  run.assert('uavstats: mission session id logged', Boolean(sessionId), true);
  run.assert('uavstats: player uid logged', Boolean(uid), true);
  const logs = [text, await fullText(run, 'hc'), await fullText(run, 'player')];
  const stats = await telemetryStats(run, sessionId, logs);
  apply(run, 'uavstats', uavStats(stats, uid));
};
