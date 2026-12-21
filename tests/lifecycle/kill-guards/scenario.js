const { killGuardsProof } = require('../../support/lifecycle/proofs-guards');
const { requireCapability, requestStop, serverRow, recordOffline, persistenceDoc, assertProof, sleep } = require('../../support/lifecycle/scenario-run');
const { waitForKillOffer } = require('../kill-offer');
const { killOwnTargets } = require('../kill-scope');

async function phasesUntilEnding(run, timeoutMs) {
  const phases = [];
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !phases.includes('Ending')) {
    const row = await serverRow(run);
    const phase = row && row.status ? ['Running', 'Ending', 'Stopping'][row.status.stopPhase] || String(row.status.stopPhase) : 'missing';
    if (phases.at(-1) !== phase) phases.push(phase);
    await sleep(200);
  }
  return phases;
}

module.exports = async function scenario(run) {
  requireCapability(run, 'declared destructive kill of the server through the API (run.declaredKill)', run.declaredKill);
  const ready = await run.waitLog('server', /\[LC\] remoteReady server \S+ client (\d{17})/, { timeoutMs: 240e3 });
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  const phases = await phasesUntilEnding(run, 60e3);
  const row = await serverRow(run);
  const early = await run.api('POST', `/gameservers/${row.id}/kill?confirmDataLoss=true`);
  await waitForKillOffer(async () => serverRow(run), 60e3);
  const unconfirmed = await run.api('POST', `/gameservers/${row.id}/kill`);
  const owned = await run.declaredKill.ownedPids();
  const all = await killOwnTargets({ request: (method, route, body) => run.api(method, route, body) }, owned);
  if (!all.response) throw new Error(`refusing kill all: offered ${JSON.stringify(all.offered)}, foreign ${JSON.stringify(all.foreign)}`);
  const stillRunning = (await serverRow(run)).processId > 0;
  const confirmed = await run.declaredKill.apiKill(() => run.api('POST', `/gameservers/${row.id}/kill?confirmDataLoss=true`));
  const exited = await run.declaredKill.waitForExit(60e3);
  const offline = await recordOffline(run, 60e3);
  const doc = await persistenceDoc(run);
  assertProof(run, killGuardsProof({ phases, early, unconfirmed, refusedAll: all.response, confirmed, stillRunning, exited, offline, doc }));
};
