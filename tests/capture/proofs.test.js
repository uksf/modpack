const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { savedShutdown, persistenceKey, readSavedShutdown } = require('./shutdown-save');
const { sealsWhileOff, startedOff } = require('./off-proof');
const { captureSwitch, panel } = require('./altis-proof');
const { archiveEntries, runDirFrom } = require('./evidence');
const { summarise, missionSessionId, playerUid } = require('../statistics/statistics');

const SAVED = [
  'Shutdown save outcome: delivered',
  'Sending mission_ended for 6a1, saved: true',
].join('\n');

test('a delivered shutdown save with the player and no boxes passes every check', () => {
  const found = { found: true, document: { objects: [{ type: 'Land_Crate' }], players: { '76561198000000001': {} } } };
  const pairs = savedShutdown(SAVED, found, { boxes: 0, uid: '76561198000000001' });
  assert.deepEqual(pairs.map(([name, actual]) => `${name}=${actual}`), [
    'save outcome delivered=ok',
    'mission_ended reports saved=true=ok',
    'API stored 0 boxes=ok',
    'API stored the player=ok',
  ]);
});

test('a missing persistence document and player fail with the reason', () => {
  const pairs = savedShutdown('', { found: false }, { boxes: 0, uid: '76561198000000001' });
  assert.deepEqual(pairs.map(([, actual]) => actual), [
    'no save outcome line',
    'no mission_ended line',
    '"no persistence document"',
    '76561198000000001 in none',
  ]);
});

test('a refused persistence read names the runner error and still checks the log lines', async () => {
  const run = {
    async mongo() {
      throw new Error('refusing filter key uksf_persistence_key_Altis_arun_rmxx1');
    },
  };
  const pairs = await readSavedShutdown(run, `loading ArmaRun_rmxx1.Altis.pbo\n${SAVED}`, { world: 'Altis', boxes: 0, uid: '76561198000000001' });
  assert.deepEqual(pairs.map(([name, actual]) => `${name}=${actual}`), [
    'save outcome delivered=ok',
    'mission_ended reports saved=true=ok',
    'API stored 0 boxes=refusing filter key uksf_persistence_key_Altis_arun_rmxx1',
    'API stored the player=refusing filter key uksf_persistence_key_Altis_arun_rmxx1',
  ]);
});

test('the persistence key is built from the run mission name and world', () => {
  assert.equal(persistenceKey('loading ArmaRun_rmxx1.VR.pbo', 'Altis'), 'uksf_persistence_key_Altis_arun_rmxx1');
  assert.equal(persistenceKey('no mission', 'VR'), '');
});

test('seals while off name each role whose seal line is missing or not done', () => {
  const pairs = sealsWhileOff({ server: 'seal done producer 1 status sealed done', hc: 'seal done producer 2 status failed x', player: '' });
  assert.deepEqual(pairs.map(([name, actual]) => `${name}=${actual}`), [
    'server seals and uploads while off=ok',
    'hc seals while off=seal done producer 2 status failed x',
    'player client seals and uploads while off=no seal line',
  ]);
});

test('a mission without an offstart line fails the started-off check without reading producers', () => {
  const pairs = startedOff(undefined, () => { throw new Error('must not read'); }, 'mission');
  assert.deepEqual(pairs, [['mission starts with capture off', 'no result', 'ok']]);
});

test('switch and panel proofs fail closed without their result lines', () => {
  assert.deepEqual(captureSwitch('', []), [['three producers active and all core switches refused', 'no switch result', 'ok']]);
  assert.deepEqual(panel('').map(([, actual]) => actual), ['no panel result', 'curator was not assigned']);
});

test('statistics summarise counts event types and keeps only the player stat fields', () => {
  const stats = summarise({
    combat: [{ events: [{ type: 'shot' }, { type: 'shot' }] }, { events: [{ type: 'kill' }] }],
    lifecycle: [{ events: [{ type: 'coma' }] }],
    players: [{ playerUid: '7656', totalShots: 2, extra: 1 }],
  });
  assert.deepEqual(stats.combat.types, { shot: 2, kill: 1 });
  assert.deepEqual(stats.lifecycle.types, { coma: 1 });
  assert.equal(stats.players['7656'].totalShots, 2);
  assert.equal(stats.players['7656'].timesInComa, null);
  assert.equal('extra' in stats.players['7656'], false);
});

test('session id and player uid come from the server log lines', () => {
  const text = '[LC] remoteReady server 12.0 client 76561198000000001 Tim\nSending mission_ended for 6a1b, saved: true';
  assert.equal(missionSessionId(text), '6a1b');
  assert.equal(playerUid(text), '76561198000000001');
  assert.equal(playerUid('[LC] remoteReady server 12.0 hc  Jarvis'), '');
});

test('archive entries list only sha256 file names and the run directory comes from -profiles', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lane3-archive-'));
  try {
    const sha = 'a'.repeat(64);
    fs.writeFileSync(path.join(dir, sha), '');
    fs.writeFileSync(path.join(dir, 'notes.txt'), '');
    assert.deepEqual(archiveEntries(dir), [{ sha256: sha }]);
    assert.deepEqual(archiveEntries(path.join(dir, 'missing')), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const runDir = runDirFrom('== "x.exe" -profiles="C:/runs/r1/profiles/arma-run-r1" -cfg=x');
  assert.equal(runDir.replace(/\\/g, '/'), 'C:/runs/r1');
});
