const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { tempDir } = require('./tempdirs');

const python = process.platform === 'win32' ? 'python' : 'python3';

function runDb(settingsContent, operation, env = process.env) {
  const settings = path.join(tempDir('db-refuse-'), 'settings.json');
  if (settingsContent !== undefined) fs.writeFileSync(settings, settingsContent);
  return spawnSync(python, [path.join(__dirname, 'db.py'), settings, operation, '{}'], { encoding: 'utf8', env });
}

function isolatedEnv() {
  const env = { ...process.env };
  delete env.LIFECYCLE_DB_NAME;
  return env;
}

test('write operations refuse to run without the isolated database', () => {
  const result = runDb(JSON.stringify({ appSettings: { connectionStrings: { database: 'mongodb://127.0.0.1:1/devLocal' } } }), 'insert-server', isolatedEnv());
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), 'refusing to run without the isolated database');
});

test('a valid settings file passes its connection string to the database guard', () => {
  const result = runDb(JSON.stringify({ appSettings: { connectionStrings: { database: 'mongodb://127.0.0.1:1/production' } } }), 'delete-server', isolatedEnv());
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), 'refusing to touch database production: the lifecycle harness only uses devLocal');
});

for (const [name, content] of [
  ['empty', JSON.stringify({ appSettings: { connectionStrings: { database: '' } } })],
  ['missing', JSON.stringify({ appSettings: { secrets: {} } })],
  ['unreadable', undefined],
  ['invalid JSON', '{'],
]) {
  test(`a settings file with an ${name} connection string fails with a hint, not a traceback`, () => {
    const result = runDb(content, 'delete-server', isolatedEnv());
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /Traceback/);
    assert.match(result.stderr, /settings file .*settings\.json/);
    assert.match(result.stderr, /pass UKSF\.Api\/appsettings\.Development\.json, the harness settingsPath/);
  });
}

test('a call without an operation prints usage with the settings hint', () => {
  const result = spawnSync(python, [path.join(__dirname, 'db.py')], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /Traceback/);
  assert.match(result.stderr, /usage: db\.py <settings file> <operation>.*appsettings\.Development\.json/);
});
