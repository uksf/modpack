const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');

test('prints the paired capture report with benchmark and deferred reads', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-report-'));
  try {
    fs.writeFileSync(path.join(dir, 'cpu.tsv'), 'label pid boundary wall utime stime clk_tck tick\n');
    fs.writeFileSync(path.join(dir, 'server.rpt'), [
      '[LCOWNER] BENCH server server 100 2',
      ...[0, 1, 2, 3, 4].map(n => `[LCOWNER] WINDOW server server ${n} ${n}`),
      '[LCOWNER] BEGIN server server 4 fps',
      ...[['off1', 60], ['on1', 50], ['off2', 70], ['on2', 55]].map(([name, fps]) => `[LCOWNER] FPS ["${name}",${fps},${fps},1]`),
      '[LCOWNER] END server server 4 fps',
      '[LCOWNER] BEGIN server server 2 times',
      '[LCOWNER] TIME [100,30,2,3,1]', '[LCOWNER] TIME [101,40,1,4,3]',
      '[LCOWNER] END server server 2 times',
    ].join('\n'));
    const output = execFileSync(process.execPath, [path.join(__dirname, 'ownercap-report.js'), dir, '20'], { encoding: 'utf8' });
    assert.match(output, /benchmark µs\/unit \| units\/frame \| late \| deferred/);
    assert.match(output, /\| -12\.5\/-15\.0\/-10\.0 \| 10\.000 \| 35\.00 \| 3 \| 7 \|/);
    const report = JSON.parse(fs.readFileSync(path.join(dir, 'ownercapture.json'), 'utf8'));
    assert.equal(report.machines[0].benchmark.microsecondsPerUnit, 10);
    assert.equal(report.machines[0].handlerMs, null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
