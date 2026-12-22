const { start, waitServer, fullText, stopAndRead, apply } = require('../session');
const { scriptedEnd } = require('../vr-proof');
const { producersFor } = require('../evidence');

async function waitMissionEndRow(run, runId) {
  const deadline = Date.now() + 60e3;
  while (Date.now() < deadline) {
    const server = producersFor(await fullText(run, 'server'), runId).find(producer => producer.producerId === '1');
    if (server && server.rawRows.some(row => row.kind === 20)) return;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`no mission end row in the server segment of ${runId} within 60 s`);
}

module.exports = async function scenario(run) {
  const cursors = await start(run, 'capturescriptedend', ['server']);
  const ending = await waitServer(run, /\[LCEND\] ending (\S+) ([a-f0-9-]+)/i, cursors.server, 240e3, 'scripted mission end');
  await waitServer(run, /\[LC\] MPEnded server /, cursors.server, 120e3, 'MPEnded');
  await waitMissionEndRow(run, ending[2]);
  const { text, producers } = await stopAndRead(run, ending[2]);
  apply(run, 'capture-scripted-end', scriptedEnd(text, producers));
};
