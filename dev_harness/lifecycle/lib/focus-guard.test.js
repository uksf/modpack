const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startFocusGuard } = require('../../lib/focus-guard');

test('tracking remains writable while the focus guard reads', { skip: process.platform !== 'win32' }, async () => {
  const guard = startFocusGuard({ seconds: 20 });
  const file = path.join(os.tmpdir(), `focus-guard-${process.pid}.pids`);
  try {
    const end = Date.now() + 6000;
    let writes = 0;
    while (Date.now() < end) {
      guard.track([12345, 67890]);
      writes++;
      await new Promise(resolve => setTimeout(resolve, 1));
    }
    assert.ok(writes > 100);
    assert.equal(fs.readFileSync(file, 'utf8'), '12345\n67890');
  } finally {
    guard.stop();
  }
});
