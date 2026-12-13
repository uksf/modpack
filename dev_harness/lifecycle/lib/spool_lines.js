const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const spool = require('./spool');

function dirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => path.join(dir, entry.name));
}

function stampFrom(parts) {
  return spool.stampValue(parts);
}

function rowFrom(line, stamp, openedMs, clockOffsetMs) {
  const raw = line.split('\t');
  const numericKind = Number(raw[1]);
  const fields = raw.slice(2).map(spool.decodeField);
  const num = (value) => value !== undefined && value !== '' && Number.isFinite(+value) ? +value : NaN;
  return {
    stamp: stamp && stamp.ms,
    absolute: !!(stamp && stamp.absolute),
    openedMs,
    clockOffsetMs,
    kind: Number.isFinite(numericKind) ? numericKind : raw[1],
    id: typeof fields[0] === 'string' ? fields[0] : raw[2],
    fields,
    pos: [num(fields[1]), num(fields[2]), num(fields[3])],
    dir: [num(fields[4]), num(fields[5]), num(fields[6])],
    vel: [num(fields[7]), num(fields[8]), num(fields[9])],
    anim: fields[10],
    stance: fields[11],
    parent: fields[12],
    flags: fields[13],
  };
}

function rowsFromLines(plain, bytes) {
  const text = plain.toString('utf8');
  let runId = '';
  let producerId = '';
  let role = '';
  let seg = '';
  let openedMs = 0;
  let clockOffsetMs = 0;
  let stamp = { ms: null, absolute: false };
  const rows = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('H\t')) {
      const parts = line.split('\t');
      runId = parts[1] || '';
      producerId = parts[2] || '';
      role = parts[3] || '';
      seg = parts[4] || '';
      openedMs = Number(parts[5]) || 0;
      clockOffsetMs = Number(parts[6]) || 0;
    } else if (line.startsWith('S\t')) {
      stamp = stampFrom(line.split('\t').slice(1));
    } else if (line.startsWith('R\t')) {
      rows.push(rowFrom(line, stamp, openedMs, clockOffsetMs));
    }
  }
  return { header: { runId, producerId, role, seg, openedMs }, rows, bytes, openedMs, clockOffsetMs };
}

function rowsFromGzip(file) {
  const buf = fs.readFileSync(file);
  return rowsFromLines(zlib.gunzipSync(buf), buf.length);
}

function readV3(root) {
  const producers = [];
  for (const server of dirs(path.join(root, 'v3'))) {
    for (const slot of dirs(server)) {
      for (const launch of dirs(slot)) {
        for (const runDir of dirs(launch)) {
          for (const producerDir of dirs(runDir)) {
            const segments = fs.readdirSync(producerDir).filter(name => name.endsWith('.seg.gz')).sort();
            const parsed = segments.map(name => ({ name, ...rowsFromGzip(path.join(producerDir, name)) }));
            const rows = spool.correctTime(parsed.flatMap(segment => segment.rows));
            producers.push({
              runId: path.basename(runDir),
              producerId: path.basename(producerDir),
              rows,
              bytes: parsed.reduce((sum, segment) => sum + segment.bytes, 0),
              segments,
              manifest: null,
            });
          }
        }
      }
    }
  }
  return spool.applyHandoffs(producers);
}

function segmentName(seg, fallback) {
  const number = Number(seg);
  return Number.isFinite(number) ? `${String(number).padStart(6, '0')}.seg.gz` : fallback;
}

function segmentsIn(root, runId) {
  const found = [];
  if (!root || !fs.existsSync(path.join(root, 'v3'))) return found;
  for (const server of dirs(path.join(root, 'v3'))) {
    for (const slot of dirs(server)) {
      for (const launch of dirs(slot)) {
        for (const runDir of dirs(launch)) {
          if (path.basename(runDir) !== runId) continue;
          for (const producerDir of dirs(runDir)) {
            const names = fs.readdirSync(producerDir).filter(name => name.endsWith('.seg.gz')).sort();
            for (const name of names) {
              found.push({
                runId,
                producerId: path.basename(producerDir),
                name,
                ...rowsFromGzip(path.join(producerDir, name)),
              });
            }
          }
        }
      }
    }
  }
  return found;
}

function archiveSegments(storeDir, entries, runId) {
  const found = [];
  if (!storeDir || !fs.existsSync(storeDir)) return found;
  for (const entry of entries || []) {
    const sha = String(entry.sha256 || entry.Sha256 || '');
    if (!/^[0-9a-f]{64}$/.test(sha)) continue;
    const file = path.join(storeDir, sha);
    if (!fs.existsSync(file)) continue;
    const parsed = rowsFromGzip(file);
    if (parsed.header.runId !== runId) continue;
    found.push({
      runId,
      producerId: String(parsed.header.producerId || entry.producerId || entry.ProducerId || ''),
      name: segmentName(parsed.header.seg || entry.segNo || entry.SegNo, `${sha}.seg.gz`),
      ...parsed,
    });
  }
  return found;
}

function segmentNumber(name) {
  const match = /^(\d+)/.exec(String(name));
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function producersFromSegments(segments) {
  const byKey = new Map();
  for (const segment of segments) {
    const key = `${segment.runId}/${segment.producerId}`;
    const producer = byKey.get(key) || {
      runId: segment.runId,
      producerId: segment.producerId,
      parsed: [],
      bytes: 0,
      manifest: null,
    };
    if (producer.parsed.some(item => item.name === segment.name)) continue;
    producer.parsed.push(segment);
    producer.bytes += segment.bytes;
    byKey.set(key, producer);
  }
  const producers = [...byKey.values()].map(producer => {
    const ordered = producer.parsed.slice().sort((left, right) => segmentNumber(left.name) - segmentNumber(right.name) || String(left.name).localeCompare(String(right.name)));
    return {
      runId: producer.runId,
      producerId: producer.producerId,
      rows: spool.correctTime(ordered.flatMap(segment => segment.rows)),
      bytes: producer.bytes,
      segments: ordered.map(segment => segment.name),
      manifest: null,
    };
  });
  return spool.applyHandoffs(producers);
}

function readCaptured(roots, storeDir, entries, runId) {
  const segments = [];
  const seen = new Set();
  const add = (segment) => {
    const key = `${segment.producerId}/${segment.name}`;
    if (seen.has(key)) return;
    seen.add(key);
    segments.push(segment);
  };
  for (const root of roots) {
    for (const segment of segmentsIn(root, runId)) add(segment);
  }
  for (const segment of archiveSegments(storeDir, entries, runId)) add(segment);
  return producersFromSegments(segments);
}

module.exports = { readV3, rowsFromGzip, rowsFromLines, readCaptured, archiveSegments };
