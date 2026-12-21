const { joinAfterStopProof } = require('../../support/lifecycle/proofs-admission');
const { requireCapability, requestStop, waitCount, stopAndCollect, logText, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'player launch without waiting for ready (run.launchPlayer) and run telemetry segments (run.telemetrySegments)', run.launchPlayer && run.telemetrySegments);
  const first = await run.waitLog('player', /\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, { timeoutMs: 240e3 });
  const connections = (await waitCount(run, 'server', /\[LC\] playerConnected server /, 1, 1)).length;
  await run.disconnect();
  await run.waitLog('server', /\[LC\] playerDisconnected server /, { timeoutMs: 60e3 });
  const cursor = await run.launchPlayer();
  const joining = await run.waitLog('player', /sessionID/, { cursor, timeoutMs: 180e3 });
  run.assert('the relaunched client starts joining the server', Boolean(joining.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  const reconnected = await waitCount(run, 'server', /\[LC\] playerConnected server /, connections + 1, 120e3);
  const { text, exited, uid } = await stopAndCollect(run, { frames: false });
  const lateText = (await logText(run, 'player')).slice(cursor);
  const segments = first.match ? await run.telemetrySegments(first.match[1]) : [];
  const joins = segments.flatMap(producer => producer.rawRows.filter(row => row.kind === 26 && row.fields[2] === uid));
  assertProof(run, joinAfterStopProof({
    text, playerUid: uid, firstToken: first.match && first.match[0],
    lateTokens: lateText.split(/\r?\n/).filter(line => /\[LCTOKEN\] stored /.test(line)),
    joins: first.match ? joins.filter(row => row.fields[0] === first.match[2]).concat(joins.filter(row => row.fields[0] !== first.match[2])) : joins,
    exited, reconnected: Boolean(reconnected),
    stopAt: text.search(/\[UKSF\] \((?:lifecycle|api|persistence|telemetry)\) (?:INFO|WARNING|ERROR): phase admitStop /),
    lastConnectAt: text.lastIndexOf('playerConnected server '),
  }));
};
