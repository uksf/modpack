const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { storedSegment } = require('./stored-segment');

test('a stored segment requires matching bytes at the content-addressed archive path', () => {
  const archive = fs.mkdtempSync(path.join(os.tmpdir(), 'stored-segment-test-'));
  const bytes = Buffer.from('abc');
  const hash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  try {
    assert.equal(storedSegment(archive, bytes), null);
    fs.writeFileSync(path.join(archive, hash), 'wrong');
    assert.equal(storedSegment(archive, bytes), null);
    fs.writeFileSync(path.join(archive, hash), bytes);
    assert.deepEqual(storedSegment(archive, bytes), { hash, bytes: 3 });
  } finally {
    fs.rmSync(archive, { recursive: true, force: true });
  }
});
