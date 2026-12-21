const { playDuringLoadProof } = require('../../support/lifecycle/proofs-admission');
const { stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const spawned = await run.waitLog('server', /\[LCLOAD\] spawned (\S+) loaded (true|false)/, { timeoutMs: 240e3 });
  run.assert('spawn probe reported before stop', Boolean(spawned.match), true);
  const { text, exited } = await stopAndCollect(run, { frames: false });
  assertProof(run, playDuringLoadProof({ text, exited }));
};
