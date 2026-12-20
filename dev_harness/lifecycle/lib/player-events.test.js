const test = require('node:test');
const assert = require('node:assert/strict');
const { getUserInfoErrors, hcUidsFromLog, sessionIdFromLog, presenceCheck } = require('./player-events');

const RPT = [
  ' 0:01:02 [UKSF] (harness) INFO: [LC] remoteReady server 1.200 hc HC_alpha Headless',
  ' 0:01:03 [UKSF] (harness) INFO: [LC] playerConnected server 1.400 76561198000000000 3 Player',
  ' 0:01:03 [UKSF] (harness) INFO: [LC] playerConnected server 1.500 HC_alpha 4 Headless',
  ' 0:09:00 [UKSF] (api) INFO: Sending mission_ended for run-1, saved: true',
].join('\r\n');

const TYPE_ERROR = [
  ' 4:10:25 Error in expression <((getUserInfo _owner) param [7, false])>',
  ' 4:10:25   Error position: <getUserInfo _owner) param [7, false])>',
  ' 4:10:25   Error Type Number, expected String',
  ' 4:10:26 Error Type String, expected Number',
  ' 4:10:27 [UKSF] (harness) INFO: [LC] users [["getUserInfo", false]]',
].join('\n');

test('getUserInfo error lines name the expression, position and following type error', () => {
  assert.deepEqual(getUserInfoErrors(TYPE_ERROR), [
    '4:10:25 Error in expression <((getUserInfo _owner) param [7, false])>',
    '4:10:25   Error position: <getUserInfo _owner) param [7, false])>',
    '4:10:25   Error Type Number, expected String',
  ]);
  assert.deepEqual(getUserInfoErrors(RPT), []);
  assert.deepEqual(getUserInfoErrors(''), []);
});

test('HC uids and the mission session id are read from the server log', () => {
  assert.deepEqual(hcUidsFromLog(RPT), ['HC_alpha']);
  assert.equal(sessionIdFromLog(RPT), 'run-1');
  assert.deepEqual(hcUidsFromLog('[LC] playerConnected server 1.000 76561198000000000 3 Player'), []);
  assert.equal(sessionIdFromLog('no mission end'), '');
});

test('delivered presence is one connect and one disconnect for the player and none for the HC', () => {
  const session = {
    playerPresence: [
      { uid: '76561198000000000', connected: '2026-08-14T12:00:00.000Z', disconnected: '2026-08-14T12:09:00.000Z' },
    ],
  };
  assert.deepEqual(presenceCheck(session, '76561198000000000', ['HC_alpha']), {
    ok: true,
    detail: 'player 76561198000000000 connected 1 disconnected 1; HC HC_alpha connected 0 disconnected 0; other none',
  });
  assert.deepEqual(presenceCheck({ playerPresence: [] }, '76561198000000000', ['HC_alpha']), {
    ok: false,
    detail: 'player 76561198000000000 connected 0 disconnected 0; HC HC_alpha connected 0 disconnected 0; other none',
  });
  assert.deepEqual(presenceCheck({
    playerPresence: [
      { uid: '76561198000000000', connected: '2026-08-14T12:00:00.000Z', disconnected: '2026-08-14T12:09:00.000Z' },
      { uid: 'HC_alpha', connected: '2026-08-14T12:00:01.000Z', disconnected: '2026-08-14T12:09:01.000Z' },
    ],
  }, '76561198000000000', ['HC_alpha']), {
    ok: false,
    detail: 'player 76561198000000000 connected 1 disconnected 1; HC HC_alpha connected 1 disconnected 1; other none',
  });
  assert.deepEqual(presenceCheck(null, '76561198000000000', []), {
    ok: false,
    detail: 'player 76561198000000000 connected 0 disconnected 0; HC none; other none',
  });
});
