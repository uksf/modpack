const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const zlib = require('zlib');
const { readRun } = require('./spool');

const DAY = 86400000;

function gzip(dir, name, plain) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), zlib.gzipSync(Buffer.from(plain)));
}

function producer(root, id) {
  return path.join(root, 'v3', 'srv', 'dedi', 'launch-a', 'run', id);
}

test('readRun decodes nested fields, midnight, and two producers from gzip', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-v3-'));
  const opened = DAY + 23 * 3600 * 1000;
  const nested = 'R\t0\tnight\t1\t2\t3\t0\t0\t0\t0\t0\t0\tamov\tSTAND\t\x1e["pelvis","head"]\t1\n';
  gzip(producer(root, '1'), '000001.seg.gz', `H\trun\t1\tserver\t1\t${opened}\t250\t3\nS\t86390000\n${nested}S\t10000\nR\t0\tnight\t1\t2\t3\t0\t0\t0\t0\t0\t0\tamov\tSTAND\t\t1\n`);
  const steady = 1700000000000;
  gzip(producer(root, '2'), '000001.seg.gz', `H\trun\t2\tserver\t1\t${steady}\t0\t0\nS\t90\nR\t0\tcar\nS\t110\nR\t0\tcar\nS\t200\nR\t12\tcar\n`);
  gzip(producer(root, '3'), '000001.seg.gz', `H\trun\t3\tserver\t1\t${steady}\t0\t0\nS\t100\nR\t12\tcar\nS\t120\nR\t0\tcar\n`);
  const producers = readRun(root);
  const night = producers.find(item => item.producerId === '1');
  const left = producers.find(item => item.producerId === '2');
  const right = producers.find(item => item.producerId === '3');
  assert.deepEqual(night.rows[0].parent, ['pelvis', 'head']);
  const day = Math.floor(opened / DAY) * DAY;
  assert.equal(night.rows[0].t, day + 86390000 + 250);
  assert.equal(night.rows[1].t, day + DAY + 10000 + 250);
  assert.deepEqual(left.rows.map(row => row.stamp), [90, 200]);
  assert.deepEqual(right.rows.filter(row => row.kind === 0).map(row => row.stamp), [120]);
});
