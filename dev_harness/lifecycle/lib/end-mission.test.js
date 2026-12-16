const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SCENARIOS } = require('../scenarios');

async function endMissionChecks(text) {
  const checks = new Map();
  const commands = [];
  const run = {
    scenario: { persistenceKey: 'test', world: 'VR' },
    command: async command => commands.push(command),
    logs: { server: { waitFor: async pattern => text.match(pattern), text: () => text } },
    check: (name, passed) => checks.set(name, !!passed),
  };
  await SCENARIOS['end-mission'].run(run, { db: () => ({ typeCounts: { Box_NATO_Ammo_F: 30 } }) });
  assert.deepEqual(commands, ['endMission']);
  return checks;
}

test('end-mission requires delivered save and saved mission ending before MPEnded', async () => {
  const delivered = '[UKSF] (persistence) INFO: Shutdown save outcome: delivered';
  const ended = 'Sending mission_ended for session-1, saved: true';
  const mpEnded = '[LC] MPEnded server 176.722';
  const addonEnded = '[UKSF] (lifecycle) INFO: MPEnded';
  const check = 'save delivered, then mission_ended saved=true, then MPEnded';
  assert.equal((await endMissionChecks([delivered, ended, mpEnded].join('\n'))).get(check), true);
  assert.equal((await endMissionChecks([delivered, addonEnded, ended, mpEnded].join('\n'))).get(check), true);
  assert.equal((await endMissionChecks([delivered, mpEnded, ended].join('\n'))).get(check), false);
  assert.equal((await endMissionChecks([delivered, mpEnded].join('\n'))).get(check), false);
});
