const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { joinShots } = require('./capture_checks');
const { readCaptured } = require('./spool_lines');

function gzip(dir, name, plain) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), zlib.gzipSync(Buffer.from(plain)));
}

function segment(producer, shotSeq, hitSeq) {
  return `H\trun\t${producer}\tserver\t1\t1700000000000\t0\t0\nS\t1000\nR\t1\tu\t${shotSeq}\tw\nR\t2\t${hitSeq}\ttgt\n`;
}

function rowsOf(producers) {
  return producers.flatMap(producer => producer.rows.map(row => Object.assign(row, { producerId: producer.producerId })));
}

test('a malformed local producer directory does not join a shot', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-oracle-local-'));
  gzip(path.join(root, 'v3', 'srv', 'dedi', 'launch-a', 'run', '1.0'), '000001.seg.gz', segment('1.0', '5', '5'));
  const rows = rowsOf(readCaptured([root], '', [], 'run'));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].producerId, '1.0');
  assert.equal(joinShots(rows).ok, false);
});

test('a malformed archive producer does not join a shot', () => {
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-oracle-archive-'));
  const sha = 'ab'.repeat(32);
  fs.writeFileSync(path.join(store, sha), zlib.gzipSync(Buffer.from(segment(' 1', '5', '5.0000'))));
  const rows = rowsOf(readCaptured([], store, [{ sha256: sha }], 'run'));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].producerId, ' 1');
  assert.equal(joinShots(rows).ok, false);
});

test('a writer producer directory joins a fixed-decimal sequence', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-oracle-ok-'));
  gzip(path.join(root, 'v3', 'srv', 'dedi', 'launch-a', 'run', '1'), '000001.seg.gz', segment('1', '5', '5.0000'));
  const rows = rowsOf(readCaptured([root], '', [], 'run'));
  assert.equal(rows.length, 2);
  assert.equal(joinShots(rows).ok, true);
});
