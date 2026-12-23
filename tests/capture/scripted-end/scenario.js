const { start, waitServer, fullText, stopAndRead, apply } = require('../session');
const { scriptedEnd } = require('../vr-proof');
const { producersFor } = require('../evidence');
const { waitMissionEndRow } = require('../mission-end-row');

module.exports = async function scenario(run) {
  const cursors = await start(run, 'capturescriptedend', ['server']);
  const ending = await waitServer(run, /\[LCEND\] ending (\S+) ([a-f0-9-]+)/i, cursors.server, 240e3, 'scripted mission end');
  await waitServer(run, /\[LC\] MPEnded server /, cursors.server, 120e3, 'MPEnded');
  await waitMissionEndRow(async () => producersFor(await fullText(run, 'server'), ending[2]), ending[2]);
  const { text, producers } = await stopAndRead(run, ending[2]);
  apply(run, 'capture-scripted-end', scriptedEnd(text, producers));
};
