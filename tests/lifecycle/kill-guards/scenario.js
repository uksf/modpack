const { killGuardsProof } = require('../../support/lifecycle/proofs-guards');
const { awaitSeen, requestStop, serverRow, recordOffline, persistenceDoc, assertProof, sleep } = require('../../support/lifecycle/scenario-run');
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

async function serverAndHcExit(run, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (run.alive('server') || run.alive('hc')) {
    if (Date.now() >= deadline) return false;
    await sleep(500);
  }
  return true;
}

module.exports = async function scenario(run) {
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  run.assert('website stop accepted', await requestStop(run), 200);
  const phases = await phasesUntilEnding(run, 60e3);
  const early = await run.api('POST', `/gameservers/${run.serverId}/kill?confirmDataLoss=true`);
  await waitForKillOffer(async () => serverRow(run), 60e3);
  const unconfirmed = await run.api('POST', `/gameservers/${run.serverId}/kill`);
  const row = await serverRow(run);
  const owned = [row.processId, ...row.headlessClients.map(client => client.processId)];
  const all = await killOwnTargets({ request: (method, route, body) => run.api(method, route, body) }, owned);
  if (!all.response) throw new Error(`refusing kill all: offered ${JSON.stringify(all.offered)}, foreign ${JSON.stringify(all.foreign)}`);
  const stillRunning = run.alive('server');
  const confirmed = await run.api('POST', `/gameservers/${run.serverId}/kill?confirmDataLoss=true`);
  const exited = await serverAndHcExit(run, 60e3);
  const offline = await recordOffline(run, 60e3);
  const doc = await persistenceDoc(run);
  assertProof(run, killGuardsProof({ phases, early, unconfirmed, refusedAll: all.response, confirmed, stillRunning, exited, offline, doc }));
};
