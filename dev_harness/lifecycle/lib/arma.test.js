const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { buildMission } = require('./arma');

test('buildMission preserves nested template functions', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mission-test-'));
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
    const output = buildMission(directory, { name: 'test', persistenceKey: 'test', world: 'VR' });
    const extracted = path.join(directory, 'extracted');
    execFileSync(process.execPath, [path.join(os.homedir(), '.pi', 'agent', 'skills', 'arma-dev-test-server', 'scripts', 'pbo-extract.mjs'), path.join(directory, output), extracted]);
    assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_preInit.sqf'), 'utf8'), 'nested function content');
    assert.equal(fs.readFileSync(path.join(extracted, 'functions', 'operation', 'fn_postInit.sqf'), 'utf8'), '\n');
    assert.match(fs.readFileSync(path.join(extracted, 'description.ext'), 'utf8'), /persistenceKey = "test";/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
