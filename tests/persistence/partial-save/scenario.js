const { partialProof } = require('../../support/lifecycle/proofs-persistence');
const { events } = require('../../support/lifecycle/events');
const { parseSqf } = require('../../support/sqf');
const { persistenceKey } = require('../../support/lifecycle/evidence');
const { requireCapability, stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

async function rawDocument(run) {
  const found = await run.mongo('persistenceSessions', { key: persistenceKey(run.serverName) });
  return found.found ? found.document : null;
}

module.exports = async function scenario(run) {
  requireCapability(run, 'save proxy in pass mode with the terminal request body (run.proxy)', run.proxy);
  await run.proxy.mode('pass');
  const seeded = await run.waitLog('server', /\[LC\] ready server \S+ (\d+)/, { timeoutMs: 240e3 });
  run.assert('600 boxes created before the seed save', seeded.match && seeded.match[1], '600');
  const seed = await stopAndCollect(run);
  const before = await rawDocument(run);
  run.assert('seed save stored 600 boxes', (await persistenceDoc(run)).typeCounts.Box_NATO_Ammo_F, 600);
  await run.proxy.clear();
  await run.relaunch();
  const { text, exited } = await stopAndCollect(run, { frames: false });
  const after = await rawDocument(run);
  const doc = await persistenceDoc(run);
  const [overshoot, phase, capturing, queued] = (events(text, 'capturePastDeadline')[0] || '').split(' ');
  const body = await run.proxy.lastSaveBody();
  run.assert('seed generation delivered', /outcome: delivered/.test(seed.text), true);
  assertProof(run, partialProof({ text, doc, before, after, ids: parseSqf(events(text, 'partialIds')[0] || '[]'), overshoot, phase, capturing, queued, body, exited }));
};
