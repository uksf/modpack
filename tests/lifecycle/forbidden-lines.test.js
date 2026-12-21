const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SAVE_SKIPPED, RESTART_COMMAND, SAVE_NOTICE } = require('./forbidden-lines');
const UNCONFIGURED = require('../../dev_harness/lifecycle/scenarios-unconfigured');

test('each forbidden addon line is found in its CBA form and the old tag is not', () => {
  assert.equal(SAVE_SKIPPED.test(' 0:41:44 [UKSF] (lifecycle) WARNING: event saveSkipped'), true);
  assert.equal(SAVE_SKIPPED.test(' 0:41:44 [LC] event saveSkipped'), false);
  assert.equal(RESTART_COMMAND.test(' 0:41:44 [UKSF] (lifecycle) INFO: command #restart'), true);
  assert.equal(RESTART_COMMAND.test(' 0:41:44 [LC] command #restart'), false);
  assert.equal(' 0:41:44 [UKSF] (lifecycle) INFO: event shutdown_saving'.match(SAVE_NOTICE)[0], '[UKSF] (lifecycle) INFO: event shutdown_saving');
  assert.equal(' 0:41:44 [UKSF] (lifecycle) INFO: event shutdown_delivering'.match(SAVE_NOTICE)[0], '[UKSF] (lifecycle) INFO: event shutdown_delivering');
  assert.equal(SAVE_NOTICE.test(' 0:41:44 [LC] event shutdown_saving'), false);
});

async function noPersistenceChecks(text) {
  const checks = new Map();
  const run = {
    stop: async () => {},
    waitForStop: async () => true,
    logs: { server: { text: () => text } },
    check: (name, passed, detail) => checks.set(name, { passed: !!passed, detail }),
  };
  await UNCONFIGURED['no-persistence'].run(run);
  return checks.get('unconfigured mission does not capture or send saving and delivering notices');
}

test('no-persistence fails when the server sends a saving notice and passes without one', async () => {
  const report = ' 0:41:44 [UKSF] (lifecycle) INFO: report persistence shutdown done unsaved';
  const clean = await noPersistenceChecks(report);
  assert.deepEqual(clean, { passed: true, detail: 'no capture or save notices' });
  const saving = await noPersistenceChecks(`${report}\n 0:41:44 [UKSF] (lifecycle) INFO: event shutdown_saving\n`);
  assert.deepEqual(saving, { passed: false, detail: '[UKSF] (lifecycle) INFO: event shutdown_saving' });
});
