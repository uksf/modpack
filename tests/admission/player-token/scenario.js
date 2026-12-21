const path = require('path');
const { playerTokenProof } = require('../../support/lifecycle/proofs-admission');
const { storedCredential } = require('../stored-credential');
const { stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const stored = await run.waitLog('player', /\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, { timeoutMs: 240e3 });
  const credential = stored.match && process.env.LOCALAPPDATA
    ? storedCredential(path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry', stored.match[1], stored.match[2]))
    : null;
  const { exited } = await stopAndCollect(run, { frames: false });
  assertProof(run, playerTokenProof({ stored: stored.match && stored.match[0], credential, exited }));
};
