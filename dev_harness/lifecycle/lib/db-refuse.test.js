const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { tempDir } = require('./tempdirs');

test('write operations refuse to run without the isolated database', () => {
  const settings = path.join(tempDir('db-refuse-'), 'settings.json');
  fs.writeFileSync(settings, JSON.stringify({ appSettings: { connectionStrings: { database: 'mongodb://127.0.0.1:1/devLocal' } } }));
  const env = { ...process.env };
  delete env.LIFECYCLE_DB_NAME;
  let failed = '';
  try {
    execFileSync('python', [path.join(__dirname, 'db.py'), settings, 'insert-server', '{}'], { encoding: 'utf8', env });
  } catch (error) {
    failed = `${error.stderr || ''} ${error.message}`;
  }
  assert.match(failed, /refusing to run without the isolated database/);
});
