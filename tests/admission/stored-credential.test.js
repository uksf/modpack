const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tempDir } = require('../../dev_harness/lifecycle/lib/tempdirs');
const { storedCredential } = require('./stored-credential');

test('a stored credential needs an issuer URL and a token in upload.credential, and never reports the token', () => {
  const spool = tempDir('stored-credential-test-');
  const file = path.join(spool, 'upload.credential');
  assert.deepEqual(storedCredential(spool), { ok: false, detail: `missing ${file}` });
  fs.writeFileSync(path.join(spool, 'upload.token'), 'legacy-token');
  assert.deepEqual(storedCredential(spool), { ok: false, detail: `missing ${file}` });
  fs.writeFileSync(file, 'http://127.0.0.1:5599\n');
  assert.deepEqual(storedCredential(spool), { ok: false, detail: `${file} has no single-word token` });
  fs.writeFileSync(file, 'secret-token');
  assert.deepEqual(storedCredential(spool), { ok: false, detail: `${file} has no issuer URL` });
  fs.writeFileSync(file, 'http://127.0.0.1:5599\nsecret-token');
  assert.deepEqual(storedCredential(spool), { ok: true, detail: `${file} issuer http://127.0.0.1:5599 token 12 chars` });
});
