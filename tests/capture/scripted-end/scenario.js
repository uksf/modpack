const { start, waitServer, stopAndRead, apply } = require('../session');
const { scriptedEnd } = require('../vr-proof');

module.exports = async function scenario(run) {
  const cursors = await start(run, 'capturescriptedend', ['server']);
  const ending = await waitServer(run, /\[LCEND\] ending (\S+) ([a-f0-9-]+)/i, cursors.server, 240e3, 'scripted mission end');
  await waitServer(run, /\[LC\] MPEnded server /, cursors.server, 120e3, 'MPEnded');
  await run.waitLog('server', /seal done producer 1 /, { cursor: cursors.server, timeoutMs: 60e3 });
  const { text, producers } = await stopAndRead(run, ending[2]);
  apply(run, 'capture-scripted-end', scriptedEnd(text, producers));
};
