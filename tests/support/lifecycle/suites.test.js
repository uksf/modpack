const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const TESTS = path.join(__dirname, '..', '..');
const SCENARIOS = ['lifecycle', 'persistence', 'admission'].flatMap(area => fs.readdirSync(path.join(TESTS, area), { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => ({ id: entry.name, suite: `${area}/${entry.name}` })));

function suiteFiles(suite) {
  const dir = path.join(TESTS, suite);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const referenced = ['preInit', 'objects'].filter(key => manifest.mission && manifest.mission[key]).map(key => path.join(dir, manifest.mission[key]));
  return { dir, manifest, referenced };
}

test('every scenario suite has a scenario module, its lcSettings, and the fixture files it names', () => {
  assert.equal(SCENARIOS.length, 27);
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

test('a scenario names the arma-run capability it is missing', async () => {
  const run = { assert() {}, waitLog: async () => ({ match: null, text: '' }), mark: async () => ({ file: 'server.rpt', size: 0 }) };
  await assert.rejects(require(path.join(TESTS, 'persistence', 'open-live', 'scenario.js'))(run), /waiting on arma-run capability: save proxy in stub mode/);
  await assert.rejects(require(path.join(TESTS, 'lifecycle', 'api-outage-lost', 'scenario.js'))({ ...run, stop() { throw new Error('reached the scenario'); } }), /reached the scenario/);
});
