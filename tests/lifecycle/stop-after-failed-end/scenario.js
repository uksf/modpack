const { awaitSeen } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const started = await run.sqf('failEnd', { expect: true });
  run.assert('end requested', started.pass ? true : started.detail, true);
  const failed = await awaitSeen(run, 'server', /\[SFE\] end failed/, 240e3);
  run.assert('the end command fails after its save', Boolean(failed.match), true);
  const requested = await run.sqf('requestShutdown', { expect: true });
  run.assert('shutdown requested', requested.pass ? true : requested.detail, true);
  const answer = await awaitSeen(run, 'server', /request shutdown generation|request refused shutdown after command/, 30e3);
  const accepted = /generation/.test(answer.match ? answer.match[0] : '');
  run.assert('shutdown is accepted after the failed end', accepted, true);
  if (!accepted) {
    await run.sqf('release', { expect: true });
    return;
  }
  const stopped = await run.stop();
  run.assert('the server shuts itself down', stopped.failures.join('; '), '');
};
