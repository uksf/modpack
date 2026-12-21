const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { SCENARIOS, PHASE_A } = require('./capabilities');

const TESTS = path.join(__dirname, '..', '..');

function suiteFiles(suite) {
  const dir = path.join(TESTS, suite);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const referenced = ['preInit', 'objects'].filter(key => manifest.mission && manifest.mission[key]).map(key => path.join(dir, manifest.mission[key]));
  return { dir, manifest, referenced };
}

test('the lane owns 27 distinct scenarios, six runnable on phase A', () => {
  assert.equal(new Set(SCENARIOS.map(item => item.id)).size, 27);
  assert.deepEqual(SCENARIOS.filter(item => item.needs.includes(PHASE_A)).map(item => item.id), [
    'stop', 'late-player', 'end-mission', 'stop-during-restart', 'vehicle-eligibility',
    'idle-shutdown',
  ]);
});

test('every scenario suite has a scenario module, its lcSettings, and the fixture files it names', () => {
  for (const item of SCENARIOS) {
    const { dir, manifest, referenced } = suiteFiles(item.suite);
    assert.equal(manifest.scenario, 'scenario.js', `${item.id} scenario`);
    assert.equal(typeof require(path.join(dir, 'scenario.js')), 'function', `${item.id} exports a function`);
    assert.equal(fs.existsSync(path.join(dir, 'lcSettings.sqf')), true, `${item.id} lcSettings.sqf`);
    assert.deepEqual(referenced.filter(file => !fs.existsSync(file)), [], `${item.id} missing fixture`);
    assert.equal(path.resolve(dir, manifest.mission.preInit), path.join(TESTS, 'support', 'fixtures', 'lifecycle-preinit.sqf'), `${item.id} preInit`);
  }
});

test('every action the shared preInit loads exists in each suite that enables it', () => {
  const flags = { lc_roundTrip: 'roundtrip.sqf', lc_terminalSave: 'terminalsave.sqf', lc_loadCancel: 'loadcancel.sqf', lc_captureFreeze: 'partialfreeze.sqf' };
  const missing = [];
  for (const item of SCENARIOS) {
    const dir = path.join(TESTS, item.suite);
    const settings = fs.readFileSync(path.join(dir, 'lcSettings.sqf'), 'utf8');
    for (const [flag, file] of Object.entries(flags)) {
      const enabled = new RegExp(`${flag} = (true|[1-9])`).test(settings);
      if (enabled && !fs.existsSync(path.join(dir, file))) missing.push(`${item.id}: ${file}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('a waiting scenario refuses with the phase B capability it needs', async () => {
  const run = { assert() {}, waitLog: async () => ({ match: null, text: '' }), mark: async () => ({ file: 'server.rpt', size: 0 }) };
  await assert.rejects(require(path.join(TESTS, 'persistence', 'open-live', 'scenario.js'))(run), /waiting on arma-run capability: save proxy in stub mode/);
  await assert.rejects(require(path.join(TESTS, 'lifecycle', 'api-outage-lost', 'scenario.js'))({ ...run, stop() { throw new Error('reached the scenario'); } }), /reached the scenario/);
});
