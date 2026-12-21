const { lateDrainTokenProof } = require('../../support/lifecycle/proofs-admission');
const { requireCapability, requestStop, stopAndCollect, logText, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  requireCapability(run, 'proxy that holds token issuance (run.proxy) and run telemetry segments (run.telemetrySegments)', run.proxy && run.telemetrySegments);
  await run.proxy.mode('hold-token');
  const held = await run.proxy.heldTokenRequests(120e3);
  const storedBeforeDrain = /\[LCTOKEN\] stored/.test(await logText(run, 'player'));
  run.assert('website stop accepted', await requestStop(run), 200);
  const drain = await run.waitLog('server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain /, { timeoutMs: 120e3 });
  const storedAtDrain = /\[LCTOKEN\] stored/.test(await logText(run, 'player'));
  await run.proxy.releaseToken();
  const stored = await run.waitLog('player', /\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, { timeoutMs: 40e3 });
  const { exited } = await stopAndCollect(run, { frames: false });
  const clientText = await logText(run, 'player');
  const segments = stored.match ? await run.telemetrySegments(stored.match[1]) : [];
  const joins = segments.flatMap(producer => producer.rawRows.filter(row => row.kind === 26 && String(row.fields[0]) === stored.match[2]));
  assertProof(run, lateDrainTokenProof({
    held, storedBeforeDrain: storedBeforeDrain || storedAtDrain, drainStarted: Boolean(drain.match),
    storedAfter: stored.match && stored.match[0], exited,
    sealed: clientText.split(/\r?\n/).some(line => /seal done producer/.test(line) && /status sealed done/.test(line)),
    joins: joins.map(row => row.fields),
  }));
};
