const { tempDir } = require('./tempdirs');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const zlib = require('zlib');
const { correctTime, decodeField } = require('./spool');

function stateAt(rows, id, stamp, intervalMs) {
  let state = null;
  for (const row of rows) {
    if (row.kind === 0 && row.id === id && row.stamp <= stamp && (!state || row.stamp > state.stamp)) state = row;
  }
  return { state, gap: state === null || stamp - state.stamp > 5000 + 2 * intervalMs };
}

function maxError(spoolRows, truthRows) {
  const truth = new Map();
  for (const row of truthRows) {
    const list = truth.get(row.id) || [];
    list.push(row.pos);
    truth.set(row.id, list);
  }
  let max = 0;
  let compared = 0;
  for (const row of spoolRows) {
    const candidates = truth.get(row.id);
    if (!candidates) continue;
    let best = Infinity;
    for (const pos of candidates) best = Math.min(best, Math.hypot(row.pos[0] - pos[0], row.pos[1] - pos[1], row.pos[2] - pos[2]));
    if (best < Infinity) { max = Math.max(max, best); compared += 1; }
  }
  return { maxMetres: max, compared };
}
const { readCaptured, readSpool, rowsFromLines } = require('./spool_lines');

const DAY = 86400000;

function gzip(dir, name, plain) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), zlib.gzipSync(Buffer.from(plain)));
}

function producer(root, id) {
  return path.join(root, 'srv', 'dedi', 'launch-a', 'run', id);
}

test('readSpool decodes nested fields, midnight, and two producers from gzip', () => {
  const root = tempDir('uksf-spool-');
  const opened = DAY + 23 * 3600 * 1000;
  const nested = 'R\t0\tnight\t1\t2\t3\t0\t0\t0\t0\t0\t0\tamov\tSTAND\t\x1e["pelvis","head"]\t1\n';
  gzip(producer(root, '1'), '000001.seg.gz', `H\trun\t1\tserver\t1\t${opened}\t250\t3\nS\t86390000\n${nested}S\t10000\nR\t0\tnight\t1\t2\t3\t0\t0\t0\t0\t0\t0\tamov\tSTAND\t\t1\n`);
  const steady = 1700000000000;
  gzip(producer(root, '2'), '000001.seg.gz', `H\trun\t2\tserver\t1\t${steady}\t0\t0\nS\t90\nR\t0\tcar\nS\t110\nR\t0\tcar\nS\t200\nR\t12\tcar\n`);
  gzip(producer(root, '3'), '000001.seg.gz', `H\trun\t3\tserver\t1\t${steady}\t0\t0\nS\t100\nR\t12\tcar\nS\t120\nR\t0\tcar\n`);
  const producers = readSpool(root);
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
  const root = tempDir('uksf-client-');
  gzip(path.join(root, 'run', '7'), '000001.seg.gz', 'H\trun\t7\tclient\t1\t1700000000000\t0\t0\nS\t1000\nR\t19\tclient\n');
  const producers = readSpool(root);
  assert.equal(producers.length, 1);
  assert.equal(producers[0].producerId, '7');
  assert.equal(producers[0].rows[0].fields[0], 'client');
  assert.equal(readCaptured([root], '', [], 'run')[0].producerId, '7');
});

test('readCaptured includes an uploaded segment missing from the spool and does not duplicate one still local', () => {
  const root = tempDir('uksf-spool-');
  const store = tempDir('uksf-archive-');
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
  const root = tempDir('uksf-order-');
  const store = tempDir('uksf-order-store-');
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

test('the reader holds decoded samples, including anchors and keep-alives, and exposes gaps', () => {
  const root = tempDir('uksf-held-');
  const sample = (stamp, x) => `S\t${stamp}\nR\t0\tunit\t${x}\t0\t0\t0\t1\t0\t0\t0\t0\tidle\tSTAND\t\t0\n`;
  gzip(producer(root, '1'), '000001.seg.gz', 'H\trun\t1\tserver\t1\t0\t0\t0\n' + sample(1000, 0) + sample(6000, 0) + sample(6800, 0) + sample(7000, 10));
  const rows = readSpool(root)[0].rows;
  assert.equal(stateAt(rows, 'unit', 5999, 200).state.stamp, 1000);
  assert.equal(stateAt(rows, 'unit', 6000, 200).state.stamp, 6000);
  assert.equal(stateAt(rows, 'unit', 6900, 200).state.pos[0], 0);
  assert.equal(stateAt(rows, 'unit', 7000, 200).state.pos[0], 10);
  assert.equal(stateAt(rows, 'unit', 12400, 200).gap, false);
  assert.equal(stateAt(rows, 'unit', 12401, 200).gap, true);
  assert.equal(stateAt(rows, 'unit', 12500, 250).gap, false);
  assert.equal(stateAt(rows, 'unit', 12501, 250).gap, true);
  assert.equal(stateAt(rows, 'missing', 7000, 200).gap, true);
  fs.rmSync(root, { recursive: true, force: true });
});

test('max error is the nearest truth position for each spooled id', () => {
  const error = maxError(
    [{ id: '2:1', pos: [10, 20, 1] }, { id: '2:1', pos: [10.004, 20, 1] }, { id: '9:9', pos: [0, 0, 0] }],
    [{ id: '2:1', pos: [10, 20, 1] }, { id: '2:1', pos: [30, 40, 1] }],
  );
  assert.equal(error.compared, 2);
  assert.ok(Math.abs(error.maxMetres - 0.004) < 1e-9);
});

test('an integer kind and variable rows keep every field and nested arrays', () => {
  const mark = String.fromCharCode(0x1e);
  const wide = ['R', '1', 'unit', ...Array.from({ length: 40 }, (_, i) => String(i))].join('\t');
  const text = `S\t1234\nR\t14\t2:1\tSoldier\tWEST\tAlpha\tJosé\nR\t7\tonly\nR\t2\t9\t${mark}["pelvis","head"]\twall\n${wide}\n`;
  const rows = rowsFromLines(Buffer.from(text), text.length).rows;
  assert.equal(rows[0].kind, 14);
  assert.equal(rows[0].stamp, 1234);
  assert.deepEqual(rows[0].fields, ['2:1', 'Soldier', 'WEST', 'Alpha', 'José']);
  assert.deepEqual(rows[1].fields, ['only']);
  assert.deepEqual(rows[2].fields, ['9', ['pelvis', 'head'], 'wall']);
  assert.equal(rows[3].fields.length, 41);
  assert.deepEqual(decodeField(mark + '[1,2]'), [1, 2]);
});

test('reads a gzip segment written by the rust writer', () => {
  const root = tempDir('uksf-spool-');
  const dir = path.join(root, 'srv', 'dedi', 'launch-a', 'run1', '1');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '../fixtures/writer-segment.bin'), path.join(dir, '000001.seg.gz'));
  const producers = readSpool(root);
  assert.equal(producers.length, 1);
  assert.equal(producers[0].runId, 'run1');
  assert.equal(producers[0].producerId, '1');
  assert.equal(producers[0].rows.length, 1);
  assert.equal(producers[0].rows[0].id, '2:9');
  assert.equal(producers[0].rows[0].stamp, 3723004);
  assert.equal(producers[0].rows[0].openedMs, 1700000000000);
  assert.equal(producers[0].rows[0].clockOffsetMs, 250);
  assert.equal(producers[0].rows[0].pos[0], 15360.123);
  assert.deepEqual(readSpool(path.join(root, 'missing')), []);
});

test('absolute time carries midnight and applies the clock offset', () => {
  const day = Date.UTC(2026, 11, 11);
  const openedMs = day + 23 * 3600000;
  const rows = correctTime([{ stamp: 86390000, openedMs, clockOffsetMs: 250 }, { stamp: 10000, openedMs, clockOffsetMs: 250 }]);
  assert.equal(rows[0].t, day + 86390000 + 250);
  assert.equal(rows[1].t, day + 86400000 + 10000 + 250);
});

test('a delayed pre-midnight anchor keeps its calendar day', () => {
  const plain = [
    'H\trun\t1\tserver\t1\t' + Date.UTC(2026, 11, 11, 23, 50, 0) + '\t0\t0',
    'S\t2026\t12\t11\t86399\t800', 'R\t0\tsample',
    'S\t2026\t12\t12\t1\t0', 'R\t0\tevent',
    'S\t2026\t12\t11\t86399\t800', 'R\t0\tanchor',
    'S\t2026\t12\t12\t2\t0', 'R\t0\tresumed', '',
  ].join('\n');
  const dated = correctTime(rowsFromLines(Buffer.from(plain), plain.length).rows);
  assert.equal(dated[0].t, Date.UTC(2026, 11, 11, 23, 59, 59, 800));
  assert.equal(dated[1].t, Date.UTC(2026, 11, 12, 0, 0, 1, 0));
  assert.equal(dated[2].t, Date.UTC(2026, 11, 11, 23, 59, 59, 800));
  assert.equal(dated[3].t, Date.UTC(2026, 11, 12, 0, 0, 2, 0));
});
