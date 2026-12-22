const { partialProof } = require('../../support/lifecycle/proofs-persistence');
const { events } = require('../../support/lifecycle/events');
const { parseSqf } = require('../../support/sqf');
const { persistenceKey } = require('../../support/lifecycle/evidence');
const { requireCapability, awaitSeen, stopAndCollect, persistenceDoc, assertProof } = require('../../support/lifecycle/scenario-run');

async function rawDocument(run) {
  const found = await run.mongo('persistenceSessions', { key: persistenceKey(run.serverName) });
  return found.found ? found.document : null;
}

module.exports = async function scenario(run) {
  requireCapability(run, 'save proxy in pass mode with the terminal request body (run.proxy)', run.proxy);
  await run.proxy.mode('pass');
  const seeded = await awaitSeen(run, 'server', /\[LC\] ready server \S+ (\d+)/, 240e3);
  run.assert('600 boxes and the persistent Eden object exist before the seed save', seeded.match && seeded.match[1], '601');
  const seed = await stopAndCollect(run);
  const before = await rawDocument(run);
  run.assert('seed save stored 600 boxes', (await persistenceDoc(run)).typeCounts.Box_NATO_Ammo_F, 600);
  await run.proxy.clear();
  await run.relaunch();
  const reloaded = await awaitSeen(run, 'server', /\[LC\] ready server \S+ (\d+)/, 240e3);
  run.assert('600 boxes and the persistent Eden object reload before the partial capture', reloaded.match && reloaded.match[1], '601');
  const { text, exited } = await stopAndCollect(run, { frames: false });
  const after = await rawDocument(run);
  const doc = await persistenceDoc(run);
  const [overshoot, phase, capturing, queued] = (events(text, 'capturePastDeadline')[0] || '').split(' ');
  const body = await run.proxy.lastSaveBody();
  run.assert('seed generation delivered', /outcome: delivered/.test(seed.text), true);
  assertProof(run, partialProof({ text, doc, before, after, ids: parseSqf(events(text, 'partialIds')[0] || '[]'), overshoot, phase, capturing, queued, body, exited }));
};
