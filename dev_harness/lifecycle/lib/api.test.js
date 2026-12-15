const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { settingsEnv, binDir } = require('./api');

test('development settings become API process environment keys', () => {
  assert.deepEqual(settingsEnv({ appSettings: { connectionStrings: { database: 'mongodb://localhost/test' }, enabled: true }, Kestrel: { Ports: [5510, 5511] } }), {
    appSettings__connectionStrings__database: 'mongodb://localhost/test',
    appSettings__enabled: 'true',
    Kestrel__Ports__0: '5510',
    Kestrel__Ports__1: '5511',
  });
});

test('API binary follows the project target rather than a stale framework directory', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lifecycle-api-'));
  try {
    const api = path.join(root, 'UKSF.Api');
    fs.mkdirSync(path.join(api, 'bin', 'Debug', 'net11.0'), { recursive: true });
    fs.mkdirSync(path.join(api, 'bin', 'Debug', 'net9.0'), { recursive: true });
    fs.writeFileSync(path.join(api, 'UKSF.Api.csproj'), '<Project><TargetFramework>net11.0</TargetFramework></Project>');
    for (const framework of ['net11.0', 'net9.0']) fs.writeFileSync(path.join(api, 'bin', 'Debug', framework, 'UKSF.Api.dll'), '');
    assert.equal(binDir(root), path.join(api, 'bin', 'Debug', 'net11.0'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
