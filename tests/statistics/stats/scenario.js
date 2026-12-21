const { requireCapability, start, waitServer, stopAndRead, apply } = require('../../capture/session');
const { statsProof } = require('../stats-proof');
const { waitPlayerStats, missionSessionId, playerUid } = require('../statistics');

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of the statistics collections');
  const cursors = await start(run, 'stats', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LC\] statsDone /, cursors.server, 400e3, 'statsDone');
  const { text } = await stopAndRead(run, '');
  const sessionId = missionSessionId(text);
  const uid = playerUid(text);
  run.assert('statistics: mission session id logged', Boolean(sessionId), true);
  run.assert('statistics: player uid logged', Boolean(uid), true);
  const stats = await waitPlayerStats(run, sessionId, uid);
  apply(run, 'statistics', statsProof(text, stats, uid));
};
