const { step, start, waitServer, stopAndRead, apply } = require('../session');
const { SWITCH, captureSwitch } = require('../altis-proof');
const { playerUid } = require('../../statistics/statistics');

module.exports = async function scenario(run) {
  for (const role of ['server', 'hc:1', 'player']) await step(run, 'rejoinSetting', role, '');
  const cursors = await start(run, 'captureswitch', ['server', 'hc:1', 'player']);
  const gap = await waitServer(run, /\[LCSWITCH\] \(capture\) INFO: (?:rejoin while disabled|fail [^\r\n]*)/, cursors.server, 220e3, 'capture gap to rejoin');
  run.assert('capture-switch-rejoin: player left while an optional area was disabled', gap[0].endsWith('rejoin while disabled'), true);
  await run.reconnect();
  await start(run, 'captureswitch', ['player']);
  const signal = await waitServer(run, SWITCH, cursors.server, 260e3, 'switch result');
  const { text, producers } = await stopAndRead(run, signal[1] || '');
  apply(run, 'capture-switch-rejoin', captureSwitch(text, producers, playerUid(text)));
};
