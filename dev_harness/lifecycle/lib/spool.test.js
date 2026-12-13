const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { correctTime, decodeField, decompress, maxError, readRun, rowsFromSegment, stateAt } = require('./spool');

test('reader holds decoded samples, including anchors and keep-alives, and exposes gaps', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-held-'));
  const dir = path.join(root, 'run', '1');
  fs.mkdirSync(dir, { recursive: true });
  const sample = (stamp, x) => `S\t${stamp}\nR\t0\tunit\t${x}\t0\t0\t0\t1\t0\t0\t0\t0\tidle\tSTAND\t\t0\n`;
  const plain = Buffer.from(sample(1000, 0) + sample(6000, 0) + sample(6800, 0) + sample(7000, 10));
  const extra = plain.length - 15;
  const size = Buffer.alloc(4);
  size.writeUInt32LE(plain.length);
  const compressed = Buffer.concat([size, Buffer.from([0xf0, ...Array(Math.floor(extra / 255)).fill(255), extra % 255]), plain]);
  const header = Buffer.alloc(24);
  header.write('UKSFCOL1');
  const strings = Buffer.concat(['run', '1', 'server'].map(value => {
    const body = Buffer.from(value);
    const length = Buffer.alloc(2);
    length.writeUInt16LE(body.length);
    return Buffer.concat([length, body]);
  }));
  const frame = Buffer.alloc(8);
  frame.writeUInt32LE(compressed.length);
  fs.writeFileSync(path.join(dir, '000001.seg'), Buffer.concat([header, strings, frame, compressed, Buffer.alloc(52)]));
  const rows = readRun(root)[0].rows;
  assert.equal(stateAt(rows, 'unit', 5999, 200).state.stamp, 1000);
  assert.equal(stateAt(rows, 'unit', 6000, 200).state.stamp, 6000);
  assert.equal(stateAt(rows, 'unit', 6900, 200).state.pos[0], 0);
  assert.equal(stateAt(rows, 'unit', 7000, 200).state.pos[0], 10);
  assert.equal(stateAt(rows, 'unit', 12204, 200).gap, false);
  assert.equal(stateAt(rows, 'unit', 12400, 200).gap, false);
  assert.equal(stateAt(rows, 'unit', 12401, 200).gap, true);
  assert.equal(stateAt(rows, 'unit', 12500, 250).gap, false);
  assert.equal(stateAt(rows, 'unit', 12501, 250).gap, true);
  assert.equal(stateAt(rows, 'missing', 7000, 200).gap, true);
  fs.rmSync(root, { recursive: true, force: true });
});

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
  fs.mkdirSync(path.join(root, 'run', '1'), { recursive: true });
  fs.writeFileSync(path.join(root, 'run', '1', 'manifest.json'), JSON.stringify({ rows: 0, dropped: 2, maxArgumentBytes: 40 }));
  const producers = readRun(root);
  assert.equal(producers.length, 1);
  assert.equal(producers[0].producerId, '1');
  assert.equal(producers[0].manifest.dropped, 2);
  assert.equal(producers[0].bytes, 0);
});

test('lz4 size-prepended block round-trips literals', () => {
  const plain = Buffer.from('hello');
  const block = Buffer.concat([Buffer.from([5, 0, 0, 0, 0x50]), plain]);
  assert.equal(decompress(block).toString(), 'hello');
});

test('rowsFromSegment reads a row after the header strings', () => {
  const text = 'S\t1\t2\t3\t4\nR\tk\tid\t1.5\t2.5\t3.5\t0\t0\t0\t0\t0\t0\ta\ts\t\t0\nS\t1234\nR\t14.0000\t2:1\tSoldier\tWEST\tAlpha\tJosé\t\t\t\t\t\t\t\t\t\t\n';
  const plain = Buffer.from(text);
  const length = plain.length - 15;
  const token = Buffer.from([0xf0, ...Array(Math.floor(length / 255)).fill(255), length % 255]);
  const compressed = Buffer.concat([Buffer.from([plain.length, 0, 0, 0]), token, plain]);
  const header = Buffer.alloc(8 + 16);
  header.write('UKSFCOL1');
  header.writeUInt16LE(1, 8);
  const strings = Buffer.concat(['run', '1', 'server'].map(value => {
    const body = Buffer.from(value);
    const len = Buffer.alloc(2);
    len.writeUInt16LE(body.length);
    return Buffer.concat([len, body]);
  }));
  const frame = Buffer.alloc(8);
  frame.writeUInt32LE(compressed.length, 0);
  const file = path.join(os.tmpdir(), 'uksf-spool-row.seg');
  fs.writeFileSync(file, Buffer.concat([header, strings, frame, compressed, Buffer.alloc(52)]));
  const parsed = rowsFromSegment(file);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[1].stamp, 1234);
  assert.equal(parsed.rows[1].kind, 14);
  assert.deepEqual(parsed.rows[1].fields.slice(0, 5), ['2:1', 'Soldier', 'WEST', 'Alpha', 'José']);
  assert.equal(parsed.rows[0].id, 'id');
  assert.equal(parsed.rows[0].stamp, 3723004);
  assert.deepEqual(parsed.rows[0].fields.slice(0, 4), ['id', '1.5', '2.5', '3.5']);
  assert.deepEqual(parsed.rows[0].pos, [1.5, 2.5, 3.5]);
});

test('decoded row times match the frame times', () => {
  const text = 'S\t20000\t1\nR\t0\ta\t1\t2\t3\t0\t0\t1\t0\t0\t0\tamov\tSTAND\t\t0\nS\t5\t33\t20\t40\nR\t0\tb\t1\t2\t3\t0\t0\t1\t0\t0\t0\tamov\tSTAND\t\t0\n';
  const plain = Buffer.from(text);
  const length = plain.length - 15;
  const token = Buffer.from([0xf0, ...Array(Math.floor(length / 255)).fill(255), length % 255]);
  const compressed = Buffer.concat([Buffer.from([plain.length, 0, 0, 0]), token, plain]);
  const header = Buffer.alloc(8 + 16);
  header.write('UKSFCOL1');
  header.writeUInt16LE(1, 8);
  const strings = Buffer.concat(['run', '1', 'server'].map(value => {
    const body = Buffer.from(value);
    const len = Buffer.alloc(2);
    len.writeUInt16LE(body.length);
    return Buffer.concat([len, body]);
  }));
  const frame = Buffer.alloc(8);
  frame.writeUInt32LE(compressed.length, 0);
  const file = path.join(os.tmpdir(), 'uksf-spool-frames.seg');
  fs.writeFileSync(file, Buffer.concat([header, strings, frame, compressed, Buffer.alloc(52)]));
  const parsed = rowsFromSegment(file);
  assert.deepEqual(parsed.rows.map(row => row.stamp), [20000001, 20000040]);
  assert.deepEqual(parsed.rows.map(row => row.id), ['a', 'b']);
});

test('readRun drops old owner samples after each handoff without crossing runs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-handoff-'));
  const write = (run, producer, text) => {
    const dir = path.join(root, run, producer);
    fs.mkdirSync(dir, { recursive: true });
    const plain = Buffer.from(text);
    const extra = plain.length - 15;
    const token = extra < 0 ? [plain.length << 4] : [0xf0, ...Array(Math.floor(extra / 255)).fill(255), extra % 255];
    const size = Buffer.alloc(4);
    size.writeUInt32LE(plain.length);
    const compressed = Buffer.concat([size, Buffer.from(token), plain]);
    const header = Buffer.alloc(24);
    header.write('UKSFCOL1');
    const strings = Buffer.concat([run, producer, 'client'].map(value => {
      const body = Buffer.from(value);
      const len = Buffer.alloc(2);
      len.writeUInt16LE(body.length);
      return Buffer.concat([len, body]);
    }));
    const frame = Buffer.alloc(8);
    frame.writeUInt32LE(compressed.length);
    fs.writeFileSync(path.join(dir, '000001.seg'), Buffer.concat([header, strings, frame, compressed, Buffer.alloc(52)]));
  };
  write('run', '1', 'S\t90\nR\t0\tcar\nS\t110\nR\t0\tcar\nS\t200\nR\t12\tcar\nS\t210\nR\t0\tcar\n');
  write('run', '2', 'S\t100\nR\t12\tcar\nS\t120\nR\t0\tcar\nS\t210\nR\t0\tcar\nS\t200\nR\t12\tcar2\n');
  write('other', '1', 'S\t110\nR\t0\tcar\n');
  const producers = readRun(root);
  assert.deepEqual(producers.find(p => p.runId === 'run' && p.producerId === '1').rows.map(r => r.stamp), [90, 200, 210]);
  assert.deepEqual(producers.find(p => p.runId === 'run' && p.producerId === '2').rows.map(r => r.kind), [12, 0, 12]);
  assert.deepEqual(producers.find(p => p.runId === 'other').rows.map(r => r.stamp), [110]);
  fs.rmSync(root, { recursive: true, force: true });
});

test('variable rows keep every field and nested arrays', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spool-var-'));
  const header = Buffer.alloc(24);
  header.write('UKSFCOL1');
  const writeStr = text => { const body = Buffer.from(text); const len = Buffer.alloc(2); len.writeUInt16LE(body.length); return Buffer.concat([len, body]); };
  const strings = Buffer.concat([writeStr('run'), writeStr('1'), writeStr('server')]);
  const mark = String.fromCharCode(0x1e);
  const wide = ['R', '1', 'unit', ...Array.from({ length: 40 }, (_, i) => String(i))].join('\t');
  const text = `S\t1\t2\t3\t4\nR\t7\tonly\nR\t2\t9\t${mark}["pelvis","head"]\twall\n${wide}\n`;
  const plain = Buffer.from(text);
  const length = plain.length - 15;
  const token = Buffer.from([0xf0, ...Array(Math.floor(length / 255)).fill(255), length % 255]);
  const compressed = Buffer.concat([Buffer.from([plain.length, 0, 0, 0]), token, plain]);
  const frame = Buffer.alloc(8);
  frame.writeUInt32LE(compressed.length);
  fs.writeFileSync(path.join(dir, '000001.seg'), Buffer.concat([header, strings, frame, compressed, Buffer.alloc(52)]));
  const rows = rowsFromSegment(path.join(dir, '000001.seg')).rows;
  assert.deepEqual(rows[0].fields, ['only']);
  assert.deepEqual(rows[1].fields, ['9', ['pelvis', 'head'], 'wall']);
  assert.equal(rows[2].fields.length, 41);
  assert.deepEqual(decodeField(mark + '[1,2]'), [1, 2]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reads a v3 gzip segment written by the rust writer', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uksf-v3-'));
  const dir = path.join(root, 'v3', 'srv', 'dedi', 'launch-a', 'run1', '1');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '../fixtures/writer-segment.bin'), path.join(dir, '000001.seg.gz'));
  const producers = readRun(root);
  assert.equal(producers.length, 1);
  assert.equal(producers[0].runId, 'run1');
  assert.equal(producers[0].producerId, '1');
  assert.equal(producers[0].rows.length, 1);
  assert.equal(producers[0].rows[0].kind, 0);
  assert.equal(producers[0].rows[0].id, '2:9');
  assert.equal(producers[0].rows[0].stamp, 3723004);
  assert.equal(producers[0].rows[0].openedMs, 1700000000000);
  assert.equal(producers[0].rows[0].clockOffsetMs, 250);
  assert.equal(producers[0].rows[0].pos[0], 15360.123);
});

test('absolute time carries midnight and applies the clock offset', () => {
  const day = Date.UTC(2026, 11, 11);
  const openedMs = day + 23 * 3600000;
  const rows = correctTime([
    { stamp: 86390000, openedMs, clockOffsetMs: 250 },
    { stamp: 10000, openedMs, clockOffsetMs: 250 },
  ]);
  assert.equal(rows[0].t, day + 86390000 + 250);
  assert.equal(rows[1].t, day + 86400000 + 10000 + 250);
  assert.ok(rows[1].t > rows[0].t);
});

test('a delayed pre-midnight anchor keeps its calendar day', () => {
  const plain = [
    'H\trun\t1\tserver\t1\t' + Date.UTC(2026, 11, 11, 23, 50, 0) + '\t0\t0',
    'S\t2026\t12\t11\t86399\t800',
    'R\t0\tsample',
    'S\t2026\t12\t12\t1\t0',
    'R\t0\tevent',
    'S\t2026\t12\t11\t86399\t800',
    'R\t0\tanchor',
    'S\t2026\t12\t12\t2\t0',
    'R\t0\tresumed',
    '',
  ].join('\n');
  const { rowsFromLines } = require('./spool_lines');
  const dated = correctTime(rowsFromLines(Buffer.from(plain), plain.length).rows);
  assert.equal(dated[0].t, Date.UTC(2026, 11, 11, 23, 59, 59, 800));
  assert.equal(dated[1].t, Date.UTC(2026, 11, 12, 0, 0, 1, 0));
  assert.equal(dated[2].t, Date.UTC(2026, 11, 11, 23, 59, 59, 800));
  assert.equal(dated[3].t, Date.UTC(2026, 11, 12, 0, 0, 2, 0));
});
