const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Run } = require('./session');
const { fullKey } = require('./checks');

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
