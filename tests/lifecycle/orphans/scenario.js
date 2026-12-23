const { orphansProof } = require('../../support/lifecycle/proofs-guards');
const { serverRow, assertProof, sleep } = require('../../support/lifecycle/scenario-run');

const ORPHAN_STOP_TIMEOUT_MS = 120e3;

async function trackedHcs(run) {
  const row = await serverRow(run);
  if (!row) throw new Error(`no gameServers row named ${run.serverName}`);
  return row.headlessClients.map(hc => hc.processId);
}

module.exports = async function scenario(run) {
  const witness = await run.witness();
  const { processId: serverPid } = await serverRow(run);
  const hcPids = await trackedHcs(run);
  if (hcPids.length !== 1) throw new Error(`expected one tracked HC, found ${JSON.stringify(hcPids)}`);
  await run.kill('server');
  let tracked = hcPids;
  const deadline = Date.now() + ORPHAN_STOP_TIMEOUT_MS;
  while (Date.now() < deadline && (run.alive('hc') || tracked.length)) {
    await sleep(2000);
    tracked = await trackedHcs(run);
  }
  assertProof(run, orphansProof({
    serverGone: !run.alive('server'),
    hcGone: !run.alive('hc'),
    witnessAlive: run.alive('witness'),
    serverPid,
    hcPids,
    tracked,
    witnessPid: witness.pid,
  }));
};
