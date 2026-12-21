const { orphansProof } = require('../../support/lifecycle/proofs-guards');
const { requireCapability, serverRow, assertProof, sleep } = require('../../support/lifecycle/scenario-run');

const ORPHAN_STOP_TIMEOUT_MS = 120e3;

module.exports = async function scenario(run) {
  requireCapability(run, 'declared server crash and an owned untracked witness process (run.declaredKill)', run.declaredKill);
  const witness = await run.declaredKill.startWitness();
  const record = await serverRow(run);
  const hcPids = (record.headlessClients || []).map(hc => hc.processId);
  if (hcPids.length !== 1) throw new Error(`expected one tracked HC, found ${JSON.stringify(record.headlessClients)}`);
  await run.declaredKill.crash('server');
  let tracked = hcPids;
  const deadline = Date.now() + ORPHAN_STOP_TIMEOUT_MS;
  while (Date.now() < deadline && (hcPids.some(pid => run.declaredKill.alive(pid)) || tracked.length)) {
    await sleep(2000);
    tracked = (((await serverRow(run)) || {}).headlessClients || []).map(hc => hc.processId);
  }
  const witnessAlive = run.declaredKill.alive(witness.pid);
  await run.declaredKill.closeWitness(witness);
  assertProof(run, orphansProof({
    serverGone: !run.declaredKill.alive(record.processId),
    hcGone: !hcPids.some(pid => run.declaredKill.alive(pid)),
    pruned: true,
    witnessAlive,
    serverPid: record.processId,
    hcPids,
    tracked,
    witnessPid: witness.pid,
  }));
};
