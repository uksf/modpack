const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SCENARIOS } = require('../scenarios');

test('stop during restart repeats the website stop while capture is held', async () => {
  const scenario = SCENARIOS['stop-during-restart'];
  const calls = [];
  const end = new Error('second stop reached');
  const run = {
    command: async name => calls.push(`command ${name}`),
    check: () => {},
    logs: { server: { waitFor: async () => true } },
    stop: async () => {
      calls.push('stop');
      if (calls.filter(call => call === 'stop').length === 2) throw end;
    },
  };
  await assert.rejects(scenario.run(run, {}), error => error === end);
  assert.deepEqual(calls, ['command restart', 'stop', 'stop']);
  assert.equal(scenario.scenario.captureHold, 8);
});
