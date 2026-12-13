const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const zlib = require('zlib');
const { readRun } = require('./spool');
const { readCaptured } = require('./spool_lines');

const DAY = 86400000;

function gzip(dir, name, plain) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), zlib.gzipSync(Buffer.from(plain)));
}

function producer(root, id) {
  return path.join(root, 'srv', 'dedi', 'launch-a', 'run', id);
}

test('readRun decodes nested fields, midnight, and two producers from gzip', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-spool-'));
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

test('reads a client producer directly beneath its run', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-client-'));
  gzip(path.join(root, 'run', '7'), '000001.seg.gz', 'H\trun\t7\tclient\t1\t1700000000000\t0\t0\nS\t1000\nR\t19\tclient\n');
  const producers = readRun(root);
  assert.equal(producers.length, 1);
  assert.equal(producers[0].producerId, '7');
  assert.equal(producers[0].rows[0].fields[0], 'client');
  assert.equal(readCaptured([root], '', [], 'run')[0].producerId, '7');
});

test('readCaptured includes an uploaded segment missing from the spool and does not duplicate one still local', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-spool-'));
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-archive-'));
  const local = 'H\trun\t1\tserver\t1\t1700000000000\t0\t0\nS\t1000\nR\t19\t0.8\t0\t0\t1\t-1\n';
  const uploaded = 'H\trun\t1\tserver\t2\t1700000000000\t0\t0\nS\t21000\nR\t19\t0.8\t0.2\t0\t5\t-5\n';
  gzip(producer(root, '1'), '000001.seg.gz', local);
  const sha = 'ab'.repeat(32);
  fs.writeFileSync(path.join(store, sha), zlib.gzipSync(Buffer.from(uploaded)));
  const other = 'cd'.repeat(32);
  fs.writeFileSync(path.join(store, other), zlib.gzipSync(Buffer.from(local)));
  const producers = readCaptured([root], store, [{ sha256: sha }, { sha256: other }, { sha256: 'nope' }], 'run');
  const weather = producers[0].rows.filter(row => row.kind === 19);
  assert.equal(producers.length, 1);
  assert.deepEqual(weather.map(row => row.fields[1]), ['0', '0.2']);
  assert.deepEqual(producers[0].segments, ['000001.seg.gz', '000002.seg.gz']);
});

function merged(localPlain, archivedPlain) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-order-'));
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-order-store-'));
  gzip(producer(root, '1'), '000002.seg.gz', localPlain);
  const sha = 'ef'.repeat(32);
  fs.writeFileSync(path.join(store, sha), zlib.gzipSync(Buffer.from(archivedPlain)));
  return readCaptured([root], store, [{ sha256: sha }], 'run');
}

test('archived segment 1 is ordered before local segment 2 for dated stamps', () => {
  const opened = Date.UTC(2026, 11, 11, 23, 50, 0);
  const archived = `H\trun\t1\tserver\t1\t${opened}\t0\t0\nS\t2026\t12\t11\t86399\t800\nR\t19\tpre\n`;
  const local = `H\trun\t1\tserver\t2\t${opened}\t0\t0\nS\t2026\t12\t12\t1\t0\nR\t19\tpost\n`;
  const producers = merged(local, archived);
  assert.deepEqual(producers[0].segments, ['000001.seg.gz', '000002.seg.gz']);
  assert.deepEqual(producers[0].rows.map(row => row.fields[0]), ['pre', 'post']);
  assert.equal(producers[0].rows[0].t, Date.UTC(2026, 11, 11, 23, 59, 59, 800));
  assert.equal(producers[0].rows[1].t, Date.UTC(2026, 11, 12, 0, 0, 1, 0));
});

test('archived segment 1 is ordered before local segment 2 for legacy midnight stamps', () => {
  const opened = Date.UTC(2026, 11, 11, 23, 50, 0);
  const archived = `H\trun\t1\tserver\t1\t${opened}\t0\t0\nS\t86399800\nR\t19\tpre\n`;
  const local = `H\trun\t1\tserver\t2\t${opened}\t0\t0\nS\t1000\nR\t19\tpost\n`;
  const producers = merged(local, archived);
  assert.deepEqual(producers[0].segments, ['000001.seg.gz', '000002.seg.gz']);
  assert.deepEqual(producers[0].rows.map(row => row.fields[0]), ['pre', 'post']);
  assert.equal(producers[0].rows[0].t, Date.UTC(2026, 11, 11, 23, 59, 59, 800));
  assert.equal(producers[0].rows[1].t, Date.UTC(2026, 11, 12, 0, 0, 1, 0));
});
