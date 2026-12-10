const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { decompress, maxError, readRun } = require('./spool');

test('max error is the nearest truth position for each spooled id', () => {
  const spool = [
    { id: '2:1', pos: [10, 20, 1] },
    { id: '2:1', pos: [10.004, 20, 1] },
    { id: '9:9', pos: [0, 0, 0] },
  ];
  const truth = [
    { id: '2:1', pos: [10, 20, 1] },
    { id: '2:1', pos: [30, 40, 1] },
  ];
  const error = maxError(spool, truth);
  assert.equal(error.compared, 2);
  assert.ok(Math.abs(error.maxMetres - 0.004) < 1e-9);
});

test('readRun sums sealed segment bytes and ignores a missing directory', () => {
  assert.deepEqual(readRun(path.join(os.tmpdir(), 'uksf-spool-missing')), []);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-spool-'));
  fs.mkdirSync(path.join(root, 'run', 'server-server'), { recursive: true });
  fs.writeFileSync(path.join(root, 'run', 'server-server', 'manifest.json'), JSON.stringify({ rows: 0, dropped: 2, maxArgumentBytes: 40 }));
  const producers = readRun(root);
  assert.equal(producers.length, 1);
  assert.equal(producers[0].manifest.dropped, 2);
  assert.equal(producers[0].bytes, 0);
});

test('lz4 size-prepended block round-trips literals', () => {
  const plain = Buffer.from('hello');
  const block = Buffer.concat([Buffer.from([5, 0, 0, 0, 0x50]), plain]);
  assert.equal(decompress(block).toString(), 'hello');
});
