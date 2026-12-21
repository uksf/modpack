const { playDuringLoadProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const spawned = await awaitSeen(run, 'server', /\[LCLOAD\] spawned (\S+) loaded (true|false)/, 240e3);
  run.assert('spawn probe reported before stop', Boolean(spawned.match), true);
  const { text, exited } = await stopAndCollect(run, { frames: false });
  assertProof(run, playDuringLoadProof({ text, exited }));
};
