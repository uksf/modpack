const { awaitSeen } = require('../../support/lifecycle/scenario-run');

async function stopAfterFailed(run, goal) {
  const started = await run.sqf('failCommand', { payload: goal, expect: true });
  run.assert(`${goal} requested`, started.pass ? true : started.detail, true);
  const failed = await awaitSeen(run, 'server', new RegExp(`\\[SFE\\] ${goal} failed`), 240e3);
  run.assert(`the ${goal} command fails after its save`, Boolean(failed.match), true);
  const mark = run.mark('server');
  const requested = await run.sqf('requestShutdown', { expect: true });
  run.assert(`shutdown requested after the failed ${goal}`, requested.pass ? true : requested.detail, true);
  const answer = await run.waitLog('server', /request shutdown generation|request refused shutdown after command/, { mark, timeoutMs: 30e3 });
  const accepted = /generation/.test(answer.match ? answer.match[0] : '');
  run.assert(`shutdown is accepted after the failed ${goal}`, accepted, true);
  if (!accepted) await run.sqf('release', { expect: true });
  const stopped = await run.stop();
  run.assert(`the server shuts itself down after the failed ${goal}`, stopped.failures.join('; '), '');
}

module.exports = async function scenario(run) {
  await stopAfterFailed(run, 'end');
  await run.relaunch();
  await stopAfterFailed(run, 'restart');
};
