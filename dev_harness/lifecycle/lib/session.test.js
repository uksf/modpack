const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Run } = require('./session');
const { fullKey } = require('../../../tests/lifecycle/checks');
const fs = require('fs');
const path = require('path');
const { tempDir } = require('./tempdirs');
const { removePlayerSpools } = require('./leftovers');

test('accepts zero to three configured headless clients', () => {
  const ctx = { hcNames: ['one', 'two', 'three'] };
  for (const count of [0, 1, 2, 3]) assert.equal(new Run(ctx, { headlessClients: count }).scenario.headlessClients, count);
  assert.throws(() => new Run(ctx, { headlessClients: 4 }), /integer from 0 to 3/);
  assert.throws(() => new Run({ hcNames: ['one'] }, { headlessClients: 2 }), /SERVER_HEADLESS_NAMES needs 2 names, found 1/);
});

test('uses the scenario world in persistence keys', () => {
  assert.equal(fullKey('test'), 'uksf_persistence_key_VR_test');
  assert.equal(fullKey('test', 'Altis'), 'uksf_persistence_key_Altis_test');
  assert.equal(new Run({ hcNames: [] }, { headlessClients: 0 }).scenario.world, 'VR');
  assert.throws(() => new Run({ hcNames: [] }, { headlessClients: 0, world: 'Malden' }), /world must be VR or Altis/);
});

test('a repeated scenario keeps its logs in its own folder', () => {
  assert.equal(new Run({ hcNames: [] }, { name: 'capture-panel', headlessClients: 0 }).scenario.folder, 'capture-panel');
  assert.equal(new Run({ hcNames: [] }, { name: 'capture-panel', folder: 'capture-panel-2', headlessClients: 0 }).scenario.folder, 'capture-panel-2');
});

test('a relaunched scenario removes the player spools of every launch and keeps an unrelated one', async () => {
  const out = tempDir('session-out-');
  const root = tempDir('session-spools-');
  const first = '11111111-1111-1111-1111-111111111111';
  const second = '22222222-2222-2222-2222-222222222222';
  const unrelated = '33333333-3333-3333-3333-333333333333';
  for (const id of [first, second, unrelated]) fs.mkdirSync(path.join(root, id));
  const serverLog = id => ({ name: 'server', text: () => ` 1:00:00 [UKSF] (api) INFO: Mission session: ${id}\n` });
  const run = new Run({ hcNames: [], out, log() {} }, { name: 'two-launch', headlessClients: 0 });
  run.logs = { server: serverLog(first) };
  run.launch = async () => { run.logs = { server: serverLog(second) }; };
  await run.relaunch('reloaded');
  const removed = removePlayerSpools(run.playerSpoolIds(), root);
  assert.deepEqual(removed.sort(), [path.join(root, first), path.join(root, second)]);
  assert.deepEqual(fs.readdirSync(root), [unrelated]);
});
