const { tempDir } = require('./tempdirs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildMission } = require('./arma');
const { packPbo } = require('./pack-pbo');

const DESCRIPTION = ['description.ext', Buffer.from('persistenceKey = "old";\nonLoadName = "old";\nminPlayers = 1;\nrespawnOnStart = 0;')];

function missionsWithTemplate(prefix, files) {
  const directory = tempDir(prefix);
  fs.writeFileSync(path.join(directory, 'UKSFTemplate.VR.pbo'), packPbo(files));
  return directory;
}

function unpack(directory, output) {
  const extracted = path.join(directory, 'extracted');
  execFileSync('hemtt', ['utils', 'pbo', 'unpack', path.join(directory, output), extracted]);
  return extracted;
}

test('buildMission preserves nested template functions', () => {
  const directory = missionsWithTemplate('mission-test-', [DESCRIPTION, ['functions\\operation\\fn_preInit.sqf', Buffer.from('nested function content')]]);
  const sentinel = path.join(directory, 'LifecycleTest.VR.pbo');
  fs.writeFileSync(sentinel, 'existing mission');
  const output = buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR' });
  const other = buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR' });
  assert.notEqual(output, other);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'existing mission');
  const extracted = unpack(directory, output);
  assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_preInit.sqf'), 'utf8'), 'nested function content');
  assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_postInit.sqf'), 'utf8'), '\n');
  assert.match(fs.readFileSync(path.join(extracted, 'description.ext'), 'utf8'), /persistenceKey = "test";/);
});

test('a failed template unpack reports the unpack failure and removes its temporary folder', () => {
  const temp = tempDir('unpack-temp-');
  const script = "try { require(process.argv[1]).buildMission(process.argv[2], { world: 'VR' }); console.log('built'); } catch (error) { console.log(error.message.split('\\n')[0]); }";
  const output = execFileSync(process.execPath, ['-e', script, path.join(__dirname, 'arma.js'), path.join(temp, 'no-missions')], { encoding: 'utf8', env: { ...process.env, TEMP: temp, TMP: temp } });
  assert.match(output, /^Command failed: hemtt utils pbo unpack .*no-missions/);
  assert.deepEqual(fs.readdirSync(temp), []);
});

test('buildMission packs every mission script that the mission compiles from its own template', () => {
  const directory = missionsWithTemplate('mission-scripts-', [DESCRIPTION]);
  const extracted = unpack(directory, buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR', ownerCapture: { costCompare: true } }));
  assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_preInit.sqf'), 'utf8'), '\n');
  const missionDir = path.join(__dirname, '..', 'mission');
  const compiled = new Set();
  for (const name of fs.readdirSync(missionDir).filter(name => name.endsWith('.sqf'))) {
    for (const match of fs.readFileSync(path.join(missionDir, name), 'utf8').matchAll(/preprocessFileLineNumbers "([^"]+)"/g)) compiled.add(match[1]);
  }
  assert.ok(compiled.has('capturesettle.sqf'));
  const missing = [...compiled].filter(name => !fs.existsSync(path.join(extracted, name)));
  assert.deepEqual(missing, []);
});
