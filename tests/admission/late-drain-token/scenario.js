const { lateDrainTokenProof } = require('../../support/lifecycle/proofs-admission');
const { requestStop, stopAndCollect, logText, assertProof, sleep } = require('../../support/lifecycle/scenario-run');
const { telemetryProducers } = require('../../support/lifecycle/spool');

const TOKEN = /^\/telemetry\/runs\/[^/]+\/producers$/;

module.exports = async function scenario(run) {
  await run.proxy.hold('all');
  const deadline = Date.now() + 120e3;
  let held = [];
  while (Date.now() < deadline) {
    held = run.proxy.held().filter(item => TOKEN.test(String(item.url || '').split('?')[0]));
    if (held.length) break;
    await sleep(250);
  }
  const storedBeforeDrain = /\[LCTOKEN\] stored/.test(await logText(run, 'player'));
  run.assert('website stop accepted', await requestStop(run), 200);
  const drain = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain /, { fromStart: true, timeoutMs: 120e3 });
  const storedAtDrain = /\[LCTOKEN\] stored/.test(await logText(run, 'player'));
  await run.proxy.release();
  const stored = await run.waitLog('player', /\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, { timeoutMs: 40e3 });
  const { exited } = await stopAndCollect(run, { frames: false });
  const clientText = await logText(run, 'player');
  const segments = stored.match ? telemetryProducers(stored.match[1]) : [];
  const joins = segments.flatMap(producer => (producer.rawRows || []).filter(row => row.kind === 26 && String(row.fields[0]) === stored.match[2]));
  assertProof(run, lateDrainTokenProof({
    held: held.length, storedBeforeDrain: storedBeforeDrain || storedAtDrain, drainStarted: Boolean(drain.match),
    storedAfter: stored.match && stored.match[0], exited,
    sealed: clientText.split(/\r?\n/).some(line => /seal done producer/.test(line) && /status sealed done/.test(line)),
    joins: joins.map(row => row.fields),
  }));
};
