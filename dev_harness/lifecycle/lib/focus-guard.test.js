const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { startFocusGuard } = require('../../lib/focus-guard');

test('tracking remains writable while the focus guard reads', { skip: process.platform !== 'win32' }, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const guard = startFocusGuard({ seconds: 20 });
  const file = path.join(os.tmpdir(), `focus-guard-${process.pid}.pids`);
  try {
    const end = Date.now() + 400;
    let writes = 0;
    while (Date.now() < end) {
      guard.track([child.pid]);
      writes++;
      await new Promise(resolve => setTimeout(resolve, 1));
    }
    assert.ok(writes > 20, `writes=${writes}`);
    assert.equal(fs.readFileSync(file, 'utf8'), String(child.pid));
  } finally {
    child.kill();
    guard.stop();
  }
});
