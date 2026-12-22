const { joinAfterStopProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, requestStop, launchAfterExit, waitCount, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');
const { telemetryProducers } = require('../../support/lifecycle/spool');

const NEVER = /(?!)/;

module.exports = async function scenario(run) {
  const first = await awaitSeen(run, 'player', /\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 240e3);
  const connections = (await waitCount(run, 'server', /\[LC\] playerConnected server /, 1, 1)).length;
  await run.disconnect();
  await run.waitLog('server', /\[LC\] playerDisconnected server /, { fromStart: true, timeoutMs: 60e3 });
  const mark = await launchAfterExit(run);
  const joining = await run.waitLog('player', /sessionID/, { mark, timeoutMs: 180e3 });
  run.assert('the relaunched client starts joining the server', Boolean(joining.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  const reconnected = await waitCount(run, 'server', /\[LC\] playerConnected server /, connections + 1, 120e3);
  const { text, exited, uid } = await stopAndCollect(run, { frames: false });
  const late = await run.waitLog('player', NEVER, { mark, timeoutMs: 1 });
  const lateTokens = (late.text || '').split(/\r?\n/).filter(line => /\[LCTOKEN\] stored /.test(line));
  const segments = first.match ? telemetryProducers(first.match[1], text) : [];
  const joins = segments.flatMap(producer => (producer.rawRows || []).filter(row => row.kind === 26 && row.fields[2] === uid));
  const firstId = first.match && first.match[2];
  assertProof(run, joinAfterStopProof({
    text, playerUid: uid, firstToken: first.match && first.match[0], lateTokens,
    joins: firstId ? joins.filter(row => row.fields[0] === firstId).concat(joins.filter(row => row.fields[0] !== firstId)) : joins,
    exited, reconnected: Boolean(reconnected),
    stopAt: text.search(/\[UKSF\] \((?:lifecycle|api|persistence|telemetry)\) (?:INFO|WARNING|ERROR): phase admitStop /),
    lastConnectAt: text.lastIndexOf('playerConnected server '),
  }));
};
