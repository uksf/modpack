const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tempDir } = require('./tempdirs');
const { commandPasswordFromBuild } = require('./command-password');

test('the command password is SERVER_COMMAND from uksf_main.pbo', () => {
  const uksf = tempDir('command-password-');
  const addons = path.join(uksf, 'addons');
  fs.mkdirSync(addons);
  fs.writeFileSync(path.join(addons, 'uksf_main.pbo'), '\0prefix\0#define SERVER_COMMAND QUOTE(x1)\r\n\0', 'latin1');
  assert.equal(commandPasswordFromBuild(uksf), 'x1');
});
