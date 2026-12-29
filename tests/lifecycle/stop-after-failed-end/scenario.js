const { awaitSeen } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const started = await run.sqf('failEnd', { expect: true });
  run.assert('end requested', started.pass ? true : started.detail, true);
  const failed = await awaitSeen(run, 'server', /\[SFE\] end failed/, 240e3);
  run.assert('the end command fails after its save', Boolean(failed.match), true);
  const requested = await run.sqf('requestShutdown', { expect: true });
  run.assert('shutdown requested', requested.pass ? true : requested.detail, true);
  const stopped = await awaitSeen(run, 'server', /\[UKSF\] \(lifecycle\) INFO: command #shutdown /, 90e3);
  run.assert('shutdown runs after the failed end', Boolean(stopped.match), true);
  if (!stopped.match) await run.sqf('release', { expect: true });
};
