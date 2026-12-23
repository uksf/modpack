const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { stopSaved } = require('./session');
const { sealsWhileOff, startedOff } = require('./off-proof');
const { captureSwitch, panel } = require('./altis-proof');
const { archiveEntries, runDirFrom } = require('./evidence');
const { telemetryStats, missionSessionId, playerUid } = require('../statistics/statistics');

const SAVED = [
  '[PERFLOG] server t=90 fps=66 frames=663',
  'request shutdown generation 1',
  '[PERFLOG][SLOW] server t=100 ms=400',
  'Shutdown save outcome: delivered',
  'Sending mission_ended for 6a1, saved: true',
  'command #shutdown 226.814',
].join('\n');

function stoppedRun(serverLog, document) {
  const asserts = {};
  const read = [];
  return {
    asserts, read,
    serverName: 'arma-run-rmxx1',
    stop: async () => ({ survivors: [], failures: [], serverLog: `serverCommand '#shutdown' by server\n${serverLog}` }),
    mongo: async (collection, filter) => {
      if (collection === 'gameServers') return { found: true, document: { name: 'arma-run-rmxx1', status: {}, processId: null } };
      read.push(filter);
      return document ? { found: true, document } : { found: false };
    },
    assert(name, actual, expected) { asserts[name] = actual === expected ? 'ok' : actual; },
  };
}

const READY = '[LC] remoteReady server 12.5 client 76561198000000001 Player';

test('a delivered shutdown save with the player and no boxes passes every check', async () => {
  const run = stoppedRun(`${READY}\n${SAVED}`, { objects: [], players: { '76561198000000001': {} } });
  const { uid } = await stopSaved(run, 'Altis');
  assert.equal(uid, '76561198000000001');
  assert.deepEqual(run.read, [{ key: 'uksf_persistence_key_Altis_arun_rmxx1' }]);
  assert.deepEqual(Object.entries(run.asserts).filter(([, result]) => result !== 'ok'), []);
  assert.equal(run.asserts['API record returns to offline'], 'ok');
});

test('a shutdown with no save outcome, no stored document and no player fails each check', async () => {
  const run = stoppedRun(READY, null);
  await stopSaved(run);
  assert.deepEqual(Object.entries(run.asserts).filter(([, result]) => result !== 'ok').map(([name]) => name), [
    'save outcome delivered', 'mission_ended reports saved=true', 'API stored 0 boxes', 'API stored the player',
    'server frame time stays under 1000 ms during the shutdown',
  ]);
});

test('a frame of a second or more during the shutdown fails with its length', async () => {
  const run = stoppedRun(`${READY}\n${SAVED.replace('ms=400', 'ms=1400')}`, { objects: [], players: { '76561198000000001': {} } });
  await stopSaved(run);
  assert.equal(run.asserts['server frame time stays under 1000 ms during the shutdown'], 'slow frames 1400 ms');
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

function statisticsRun(mission) {
  const asserts = [];
  const collections = { missionStats: [mission], playerMissionStats: [{ playerUid: '7656', totalShots: 2 }], telemetrySegments: [{}, {}] };
  return { asserts, find: async name => collections[name], assert: (name, actual, expected) => asserts.push([name, actual, expected]) };
}

test('telemetry statistics are read once the mission is stamped with every uploaded segment', async context => {
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const logs = ['seal done producer 1 status sealed done'];
  const finish = async promise => {
    let result;
    promise.then(value => { result = value; });
    for (let turn = 0; !result && turn < 400; turn += 1) {
      await new Promise(resolve => setImmediate(resolve));
      context.mock.timers.tick(2000);
    }
    return result;
  };
  const stamped = statisticsRun({ telemetryRun: '6a1', telemetrySegments: 2 });
  assert.equal((await finish(telemetryStats(stamped, '6a1', logs))).players['7656'].totalShots, 2);
  assert.deepEqual(stamped.asserts, [['telemetry statistics stamped for this run', 'ok', 'ok']]);
  const short = statisticsRun({ telemetryRun: '6a1', telemetrySegments: 1 });
  await finish(telemetryStats(short, '6a1', logs));
  assert.deepEqual(short.asserts, [['telemetry statistics stamped for this run', 'telemetry stamp segments 1 is not uploaded 2', 'ok']]);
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
