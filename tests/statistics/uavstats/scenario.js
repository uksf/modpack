const { requireCapability, start, waitServer, stopAndRead, apply } = require('../../capture/session');
const { uavStats } = require('../stats-proof');
const { waitPlayerStats, missionSessionId, playerUid } = require('../statistics');

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of the statistics collections');
  const cursors = await start(run, 'uavstats', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LC\] uavDone /, cursors.server, 300e3, 'uavDone');
  const { text } = await stopAndRead(run, '');
  const sessionId = missionSessionId(text);
  const uid = playerUid(text);
  run.assert('uavstats: mission session id logged', Boolean(sessionId), true);
  run.assert('uavstats: player uid logged', Boolean(uid), true);
  const stats = await waitPlayerStats(run, sessionId, uid);
  apply(run, 'uavstats', uavStats(stats, uid));
};
