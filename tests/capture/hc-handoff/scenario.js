const { requireCapability, start, waitServer, stopAndRead, apply } = require('../session');
const { captureHandoff } = require('../handoff-proof');

module.exports = async function scenario(run) {
  requireCapability(run, 'kill', 'declared destructive kill of the HC');
  const cursors = await start(run, 'capturehandoff', ['server']);
  const ready = await waitServer(run, /\[LCHANDOFF\] ready (\S+) (\S+) (\S+) (\d+) (\d+)/, cursors.server, 180e3, 'HC ownership setup');
  run.assert('capture-hc-handoff: two infantry are owned by the HC before the kill', ready[4] === ready[5] && +ready[5] > 2, true);
  await run.kill('hc');
  await waitServer(run, /\[LCHANDOFF\] events/, cursors.server, 180e3, 'takeover events');
  await waitServer(run, /\[LCHANDOFF\] finish (true|false) ([\d.]+)/, cursors.server, 30e3, 'handoff finish');
  const runId = await telemetryRun(run, cursors.server);
  const { text, producers } = await stopAndRead(run, runId);
  apply(run, 'capture-hc-handoff', captureHandoff(text, producers));
};

async function telemetryRun(run, cursor) {
  const found = await run.waitLog('server', /\[LC\] scriptEnd server \S+ capturehandoff ([a-f0-9-]+)/i, { cursor, timeoutMs: 60e3 });
  return found.match ? found.match[1] : '';
}
