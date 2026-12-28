const { awaitSeen } = require('../../support/lifecycle/scenario-run');

const SETTLE_MS = 5e3;
const settle = () => new Promise(resolve => setTimeout(resolve, SETTLE_MS));

async function step(run, action, role = 'server') {
  const result = await run.sqf(action, { role, expect: true });
  run.assert(action, result.pass ? true : result.detail ?? result.observed, true);
}

module.exports = async function scenario(run) {
  await step(run, 'placeFortification');
  await settle();
  await step(run, 'removeFortification', 'player');
  await settle();
  await step(run, 'save');
  const { match, text } = await awaitSeen(run, 'server', /\[CON\] saved fence gone (\w+) record kept (\w+)/, 60e3);
  run.assert('server saw the removal event', /\[CON\] deleted event sees a live object/.test(text), true);
  run.assert('a fortification that a player picks up is gone from the save', match && match.slice(1, 3).join(' '), 'true false');

  await step(run, 'saveDeadPlayer');
  await step(run, 'requestRedeploy', 'player');
  await settle();
  await step(run, 'redeploy', 'player');
};
