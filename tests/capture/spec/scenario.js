const { start, waitServer, stopAndRead, fullText, apply, lifecycleRow } = require('../session');
const { producersFor } = require('../evidence');
const { captureSpec } = require('../spec-proof');
const { readReportedLifecycle, CAPTURE } = require('../../lifecycle/lifecycle-report');

module.exports = async function scenario(run) {
  const cursors = await start(run, 'capturespec', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[CAPTURESPEC\] DONE/, cursors.server, 480e3, 'capture spec mission');
  const { text } = await stopAndRead(run, '');
  let reported;
  try {
    await run.api('GET', '/gameservers/lifecycle');
    reported = await readReportedLifecycle(lifecycleRow(run), CAPTURE, 240e3);
  } catch (error) {
    reported = { ok: false, detail: error.message };
  }
  run.assert('capture-spec: API row received the shutdown phases, sealed server and client, and an open headless client', reported.ok ? 'ok' : reported.detail, 'ok');
  const missionName = (text.match(/ArmaRun_[a-z0-9]+/) || [''])[0];
  apply(run, 'capture-spec', captureSpec({
    text,
    hcText: await fullText(run, 'hc'),
    playerText: await fullText(run, 'player'),
    read: runId => producersFor(text, runId),
    missionName,
  }));
};
