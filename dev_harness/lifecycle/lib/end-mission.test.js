const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SCENARIOS } = require('../scenarios');

async function endMissionChecks(text, { stopStatus = 200, exits = true } = {}) {
  const checks = new Map();
  const commands = [];
  const run = {
    scenario: { persistenceKey: 'test', world: 'VR' },
    command: async command => commands.push(command),
    stop: async () => { commands.push('website stop'); return { status: stopStatus }; },
    waitForStop: async () => { commands.push('wait for stop'); return exits; },
    ownProcesses: () => exits ? [] : [{ pid: 7 }],
    logs: { server: { waitFor: async pattern => text.match(pattern), text: () => text } },
    check: (name, passed) => checks.set(name, !!passed),
  };
  await SCENARIOS['end-mission'].run(run, { db: () => ({ typeCounts: { Box_NATO_Ammo_F: 30 } }) });
  return { checks, commands };
}

const delivered = '[UKSF] (persistence) INFO: Shutdown save outcome: delivered';
const ended = 'Sending mission_ended for session-1, saved: true';
const mpEnded = '[LC] MPEnded server 176.722';

test('end-mission requires delivered save and saved mission ending before MPEnded', async () => {
  const addonEnded = '[UKSF] (lifecycle) INFO: MPEnded';
  const check = 'save delivered, then mission_ended saved=true, then MPEnded';
  assert.equal((await endMissionChecks([delivered, ended, mpEnded].join('\n'))).checks.get(check), true);
  assert.equal((await endMissionChecks([delivered, addonEnded, ended, mpEnded].join('\n'))).checks.get(check), true);
  assert.equal((await endMissionChecks([delivered, mpEnded, ended].join('\n'))).checks.get(check), false);
  assert.equal((await endMissionChecks([delivered, mpEnded].join('\n'))).checks.get(check), false);
});

test('end-mission closes its server with a website stop and waits for every process to exit', async () => {
  const check = 'server and HC processes exit after a website stop';
  const text = [delivered, ended, mpEnded].join('\n');
  const graceful = await endMissionChecks(text);
  assert.deepEqual(graceful.commands, ['endMission', 'website stop', 'wait for stop']);
  assert.equal(graceful.checks.get(check), true);
  assert.equal((await endMissionChecks(text, { exits: false })).checks.get(check), false);
  assert.equal((await endMissionChecks(text, { stopStatus: 400 })).checks.get(check), false);
});
