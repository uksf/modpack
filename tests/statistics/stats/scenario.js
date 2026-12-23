const { requireCapability, start, waitServer, stopSaved, fullText, apply } = require('../../capture/session');
const { statsProof } = require('../stats-proof');
const { telemetryStats, missionSessionId } = require('../statistics');

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of the statistics collections');
  const cursors = await start(run, 'stats', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LC\] statsDone /, cursors.server, 400e3, 'statsDone');
  const { text, uid } = await stopSaved(run);
  const sessionId = missionSessionId(text);
  run.assert('statistics: mission session id logged', Boolean(sessionId), true);
  run.assert('statistics: player uid logged', Boolean(uid), true);
  const logs = [text, await fullText(run, 'hc'), await fullText(run, 'player')];
  const stats = await telemetryStats(run, sessionId, logs);
  apply(run, 'statistics', statsProof(text, stats, uid));
};
