const { test } = require('node:test');
const assert = require('node:assert/strict');
const scenario = require('../scenarios-admission')['stop-during-load'];

test('cancelled load waits for the offline record before relaunch', async () => {
  let release;
  const offline = new Promise(resolve => { release = resolve; });
  const calls = [];
  let offlineCalls = 0;
  const doc = { savedAt: 'saved', typeCounts: { Box_NATO_Ammo_F: 5 }, players: { player: { position: [] } } };
  const log = {
    waitFor: async pattern => pattern.source.includes('cancel box')
      ? ['cancel', 'box', '1', 'false'] : ['drained', 'false', '0', 'false'],
    lines: pattern => pattern.source.includes('shutdown_stopping') ? ['event shutdown_stopping unsaved'] : [],
    has: () => false,
    text: () => '',
  };
  const run = {
    scenario: { persistenceKey: 'test', world: 'VR' }, playerUid: 'player', logs: { server: log },
    stop: async () => {}, check: () => {}, ownProcesses: () => [], phasesSeen: () => [],
    waitForStop: async () => true,
    waitForRecordOffline: async () => { offlineCalls++; if (offlineCalls === 3) return offline; return true; },
    relaunch: async label => { calls.push(label); },
  };
  const ctx = { db: () => doc, out: require('node:os').tmpdir() };
  const executing = scenario.run(run, ctx);
  for (let i = 0; i < 20 && offlineCalls < 3; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(offlineCalls, 3, 'the first cancelled server record must be checked for offline');
  assert.deepEqual(calls, ['seeded', 'control']);
  release(true);
  await executing;
  assert.deepEqual(calls, ['seeded', 'control', 'outer-cancelled']);
});
