const { awaitSeen } = require('../../support/lifecycle/scenario-run');

const EXPECTED_RESULTS = 28;

module.exports = async function scenario(run) {
  const started = await run.sqf('fidelity', { expect: true });
  run.assert('fidelity checks started', started.pass ? true : started.detail, true);
  const { match, text } = await awaitSeen(run, 'server', /\[FID\] finished/, 120e3);
  run.assert('fidelity checks finished', Boolean(match), true);
  const results = [...text.matchAll(/\[FID\] ([^|\r\n]+)\|(true|false)\|(.*)/g)];
  run.assert('every fidelity check reported', results.length, EXPECTED_RESULTS);
  for (const [, name, passed, detail] of results) {
    run.assert(name, passed === 'true' ? true : detail, true);
  }
};
