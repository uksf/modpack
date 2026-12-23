const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { storage, summarise, toCsv } = require('./op-scale/capacity');
const { archiveReader, spoolFiles } = require('./op-scale/segments');

const MINUTE = 60e3;

function segment(producerId, segNo, openedMinute, bytes, kinds = {}) {
  return { producerId, segNo, openedMs: openedMinute * MINUTE, bytes, kinds };
}

function role(producerId, livingAi, fpsAverage, fpsMinimum, shots, droppedRows = 0) {
  return { producerId, livingAi, vehicles: 100, fpsAverage, fpsMinimum, shots, droppedRows };
}

const SAMPLES = [
  {
    minute: 0, atMs: 0,
    roles: { server: role(1, 1, 50, 45, 0), 'hc:1': role(2, 20, 60, 55, 10) },
    archive: {}, spool: { 1: { bytes: 900, segments: 1 } }, waiting: {},
  },
  {
    minute: 6, atMs: 6 * MINUTE,
    roles: { server: role(1, 0, 40, 12, 0), 'hc:1': role(2, 125, 30.5, 9, 1210, 4) },
    archive: { 1: { bytes: 5000, segments: 5 }, 2: { bytes: 7000, segments: 6 } }, spool: { 1: { bytes: 300, segments: 1 }, 2: { bytes: 800, segments: 2 } }, waiting: { 2: { bytes: 500, segments: 1 } },
  },
];

const SEGMENTS = [
  segment(1, 1, 0, 9e6, { 0: 100, 18: 1 }), segment(1, 2, 5, 1e6, { 0: 10 }), segment(1, 3, 6, 2e6, { 0: 20 }), segment(1, 4, 7, 5e6, { 1: 3 }),
  segment(2, 1, 5, 4e6, { 1: 7 }), segment(2, 4, 7, 6e6),
];

test('the steady rate drops the first five minutes and the last, unfinished interval', () => {
  const summary = summarise({ segments: SEGMENTS, samples: SAMPLES, startMs: 0, endMs: 7 * MINUTE });
  assert.equal(summary.producers[1].steadyMbPerHour, 90);
  assert.equal(summary.producers[2].steadyMbPerHour, 120);
  assert.equal(summary.steadyMbPerHour, 210);
  assert.equal(summary.operationMb, 735);
});

test('a run that ends inside the first five minutes has no steady rate', () => {
  const summary = summarise({ segments: SEGMENTS.slice(0, 1), samples: SAMPLES, startMs: 0, endMs: 4 * MINUTE });
  assert.equal(summary.steadyMbPerHour, null);
  assert.equal(summary.operationMb, null);
  assert.equal(summary.producers[1].steadyMbPerHour, null);
});

test('segments opened after the load ended do not count in the steady rate', () => {
  const late = [...SEGMENTS, segment(1, 5, 9, 500e6), segment(1, 6, 10, 1)];
  assert.equal(summarise({ segments: late, samples: SAMPLES, startMs: 0, endMs: 7 * MINUTE }).steadyMbPerHour, 210);
});

test('totals, rows by kind and missing segment numbers come from the archive', () => {
  const summary = summarise({ segments: SEGMENTS, samples: SAMPLES, startMs: 0, endMs: 7 * MINUTE });
  assert.equal(summary.totalBytes, 27e6);
  assert.deepEqual(summary.rowsByKind, { 0: 130, 1: 10, 18: 1 });
  assert.deepEqual([summary.producers[1].bytes, summary.producers[1].segments, summary.producers[1].missing], [17e6, 4, []]);
  assert.deepEqual([summary.producers[2].bytes, summary.producers[2].segments, summary.producers[2].missing], [10e6, 2, [2, 3]]);
});

test('a producer whose archive starts after segment 1 is missing the first ones', () => {
  const summary = summarise({ segments: [segment(3, 3, 0, 10)], samples: SAMPLES, startMs: 0, endMs: MINUTE });
  assert.deepEqual(summary.producers[3].missing, [1, 2]);
});

test('backlog, shots, frame rates and living AI come from the samples', () => {
  const summary = summarise({ segments: SEGMENTS, samples: SAMPLES, startMs: 0, endMs: 7 * MINUTE });
  assert.deepEqual(summary.largestBacklog, { minute: 6, bytes: 500, segments: 1 });
  assert.equal(summary.shotsPerHour, 12000);
  assert.deepEqual(summary.droppedBeforeStop, { server: 0, 'hc:1': 4 });
  assert.deepEqual(summary.fps, { server: { average: 45, minimum: 12 }, 'hc:1': { average: 45.3, minimum: 9 } });
  assert.deepEqual(summary.mostLivingAi, { server: 1, 'hc:1': 125 });
});

test('the CSV has one line per minute with each role and its stored bytes', () => {
  assert.equal(toCsv(SAMPLES), [
    'minute,vehicles,server producerId,server livingAi,server fpsAverage,server fpsMinimum,server shots,server droppedRows,server archiveBytes,server archiveSegments,server spoolBytes,server spoolSegments,hc:1 producerId,hc:1 livingAi,hc:1 fpsAverage,hc:1 fpsMinimum,hc:1 shots,hc:1 droppedRows,hc:1 archiveBytes,hc:1 archiveSegments,hc:1 spoolBytes,hc:1 spoolSegments',
    '0,100,1,1,50,45,0,0,0,0,900,1,2,20,60,55,10,0,0,0,0,0',
    '6,100,1,0,40,12,0,0,5000,5,300,1,2,125,30.5,9,1210,4,7000,6,800,2',
    '',
  ].join('\n'));
});

test('the archive and the spool are read per producer', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c1-capacity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const gzip = zlib.gzipSync('H\trun-a\t2\thc\t3\t60000\t0\t0\nS\t2026\t1\t1\t0\t0\nR\t0\tx\nR\t1\ty\nR\t0\tz\n');
  const archive = path.join(dir, 'archive');
  const read = archiveReader(archive);
  assert.deepEqual(read(), []);
  fs.mkdirSync(archive);
  fs.writeFileSync(path.join(archive, 'a'.repeat(64)), gzip);
  fs.writeFileSync(path.join(archive, 'upload.tmp'), 'partial');
  assert.deepEqual(read(), [{ runId: 'run-a', producerId: 2, segNo: 3, openedMs: 60000, bytes: gzip.length, kinds: { 0: 2, 1: 1 } }]);

  const spool = path.join(dir, 'spool', 'server', 'hc-1', 'launch', 'run-a', '12');
  fs.mkdirSync(spool, { recursive: true });
  fs.writeFileSync(path.join(spool, '000001.seg.gz'), '12345');
  fs.writeFileSync(path.join(spool, '000002.open'), '123');
  fs.writeFileSync(path.join(spool, 'seg.hwm'), '2');
  assert.deepEqual(storage(spoolFiles(path.join(dir, 'spool'))), { 12: { bytes: 8, segments: 2 } });
  assert.deepEqual(spoolFiles(path.join(dir, 'absent')), []);
});
