const { tempDir } = require('./tempdirs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { buildMission } = require('./arma');

test('buildMission preserves nested template functions', () => {
  const directory = tempDir('mission-test-');
  try {
    const files = [
      ['description.ext', Buffer.from('persistenceKey = "old";\nonLoadName = "old";\nminPlayers = 1;\nrespawnOnStart = 0;')],
      ['functions\\operation\\fn_preInit.sqf', Buffer.from('nested function content')]
    ];
    const zero = value => Buffer.from(value + '\0', 'latin1');
    const integers = (...values) => {
      const buffer = Buffer.alloc(values.length * 4);
      values.forEach((value, index) => buffer.writeUInt32LE(value, index * 4));
      return buffer;
    };
    const headers = [zero(''), integers(0x56657273, 0, 0, 0, 0), zero('')];
    for (const [name, data] of files) headers.push(zero(name), integers(0, data.length, 0, 0, data.length));
    const body = Buffer.concat([...headers, zero(''), integers(0, 0, 0, 0, 0), ...files.map(([, data]) => data)]);
    fs.writeFileSync(path.join(directory, 'UKSFTemplate.VR.pbo'), Buffer.concat([body, Buffer.from([0]), crypto.createHash('sha1').update(body).digest()]));
    const sentinel = path.join(directory, 'LifecycleTest.VR.pbo');
    fs.writeFileSync(sentinel, 'existing mission');
    const output = buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR' });
    const other = buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR' });
    assert.notEqual(output, other);
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'existing mission');
    const extracted = path.join(directory, 'extracted');
    execFileSync('hemtt', ['utils', 'pbo', 'unpack', path.join(directory, output), extracted]);
    assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_preInit.sqf'), 'utf8'), 'nested function content');
    assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_postInit.sqf'), 'utf8'), '\n');
    assert.match(fs.readFileSync(path.join(extracted, 'description.ext'), 'utf8'), /persistenceKey = "test";/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('a failed template unpack removes its temporary folder', () => {
  const temp = tempDir('unpack-temp-');
  const script = "try { require(process.argv[1]).buildMission(process.argv[2], { world: 'VR' }); } catch {}";
  execFileSync(process.execPath, ['-e', script, path.join(__dirname, 'arma.js'), path.join(temp, 'no-missions')], { env: { ...process.env, TEMP: temp, TMP: temp } });
  assert.deepEqual(fs.readdirSync(temp), []);
});

test('buildMission packs every mission script that the mission compiles', () => {
  const directory = tempDir('mission-scripts-');
  try {
    const files = [['description.ext', Buffer.from('persistenceKey = "old";\nonLoadName = "old";\nminPlayers = 1;\nrespawnOnStart = 0;')]];
    const zero = value => Buffer.from(value + '\0', 'latin1');
    const integers = (...values) => {
      const buffer = Buffer.alloc(values.length * 4);
      values.forEach((value, index) => buffer.writeUInt32LE(value, index * 4));
      return buffer;
    };
    const headers = [zero(''), integers(0x56657273, 0, 0, 0, 0), zero('')];
    for (const [name, data] of files) headers.push(zero(name), integers(0, data.length, 0, 0, data.length));
    const body = Buffer.concat([...headers, zero(''), integers(0, 0, 0, 0, 0), ...files.map(([, data]) => data)]);
    fs.writeFileSync(path.join(directory, 'UKSFTemplate.VR.pbo'), Buffer.concat([body, Buffer.from([0]), crypto.createHash('sha1').update(body).digest()]));
    const output = buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR', ownerCapture: { costCompare: true } });
    const extracted = path.join(directory, 'extracted');
    execFileSync('hemtt', ['utils', 'pbo', 'unpack', path.join(directory, output), extracted]);
    const missionDir = path.join(__dirname, '..', 'mission');
    const compiled = new Set();
    for (const name of fs.readdirSync(missionDir).filter(name => name.endsWith('.sqf'))) {
      for (const match of fs.readFileSync(path.join(missionDir, name), 'utf8').matchAll(/preprocessFileLineNumbers "([^"]+)"/g)) compiled.add(match[1]);
    }
    assert.ok(compiled.has('capturesettle.sqf'));
    const missing = [...compiled].filter(name => !fs.existsSync(path.join(extracted, name)));
    assert.deepEqual(missing, []);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
