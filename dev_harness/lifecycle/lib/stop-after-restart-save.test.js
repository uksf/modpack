const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SCENARIOS } = require('../scenarios');
const { RESTART_SAVE } = require('../../../tests/lifecycle/lifecycle-report');

const SAMPLES = ['API persistence save: 20 objects, 1 players', '[UKSF] (lifecycle) INFO: request shutdown generation 2'];

test('stop after restart save requests shutdown while the restart save is held, then releases it', async () => {
  const scenario = SCENARIOS['stop-after-restart-save'];
  const calls = [];
  const end = new Error('shutdown wait reached');
  let held = 0;
  const run = {
    command: async name => { calls.push(`command ${name}`); held = 1; },
    check: (name, ok) => calls.push(`check ${name} ${ok}`),
    logs: { server: { waitFor: async pattern => { calls.push(`wait ${SAMPLES.find(sample => pattern.test(sample))}`); return ['']; } } },
    stop: async () => calls.push('stop'),
    waitForStop: async () => { throw end; },
  };
  const ctx = {
    serverName: 'LifecycleTest',
    api: {
      lifecycle: async () => ({
        goal: RESTART_SAVE.goal,
        phase: RESTART_SAVE.phase,
        phases: RESTART_SAVE.phases.map(item => {
          const [goal, phase] = item.split(':');
          return { goal, phase };
        }),
        reportedProducers: RESTART_SAVE.producers.map(item => {
          const [role, seal] = item.split(':');
          return { role, seal };
        })
      })
    },
    saveProxy: { heldSaves: () => held, releaseSave: () => calls.push('release') }
  };
  await assert.rejects(scenario.run(run, ctx), error => error === end);
  assert.deepEqual(calls, [
    'command restart',
    'wait API persistence save: 20 objects, 1 players',
    'check the restart save is submitted and held at the API boundary true',
    'stop',
    'wait [UKSF] (lifecycle) INFO: request shutdown generation 2',
    'check the shutdown upgrade is accepted while the restart save is outstanding true',
    'release',
    'check API row received the restart phases, the shutdown drain, and sealed producers true',
  ]);
  assert.equal(scenario.scenario.saveProxy, 'hold-save');
});
