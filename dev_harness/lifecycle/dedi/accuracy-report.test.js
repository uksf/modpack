const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { analyze } = require('./accuracy-report');

test('reads frame truth and actual scheduler samples in separate dumps', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'accuracy-rpt-'));
  const file = path.join(dir, 'server.rpt');
  try {
    const kinds = ['infantry', 'ground', 'helicopter', 'jet'];
    const truth = [], rows = [];
    for (let stage = 1; stage <= 11; stage += 2) for (const [index, kind] of kinds.entries()) {
      const id = `2:${index}`;
      for (let i = 0; i <= 10; i++) {
        const time = stage * 1000 + i * 10;
        truth.push(`[LCOWNER] TRUTH ${JSON.stringify([time, kind, id, [String(i), '0', '0'], [100, 0, 0], [1, 0, 0], '', stage])}`);
        if (i === 0 || i === 10) rows.push(`[LCOWNER] ROW ${JSON.stringify([[0, 0, 0, 0], id, [String(i), '0', '0'], [1, 0, 0], [100, 0, 0], '', '', false, time, stage])}`);
      }
    }
    fs.writeFileSync(file, [...rows, `[LCOWNER] BEGIN server server ${truth.length} truth`, ...truth, `[LCOWNER] END server server ${truth.length} truth`].join('\n'));
    const report = await analyze([file], 10);
    assert.deepEqual(report.issues, []);
    const jet = report.rows.find(row => row.class === 'jet' && row.method === 'hold' && row.source === 'scheduler');
    assert.equal(jet.count, 54);
    assert.equal(jet.p95, 9);
    assert.equal(jet.pass, false);
    const linear = report.rows.find(row => row.class === 'jet' && row.method === 'linear' && row.source === 'scheduler');
    assert.ok(linear.max < 1e-10);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
