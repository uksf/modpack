const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const spool = require('./spool');

function dirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => path.join(dir, entry.name));
}

function stampFrom(parts) {
  const numbers = parts.map(Number);
  if (numbers.length === 1) return numbers[0];
  if (numbers.length === 2) return numbers[0] * 1000 + numbers[1];
  return ((numbers[0] * 60 + numbers[1]) * 60 + numbers[2]) * 1000 + (numbers[3] || 0);
}

function rowFrom(line, stamp, openedMs, clockOffsetMs) {
  const raw = line.split('\t');
  const numericKind = Number(raw[1]);
  const fields = raw.slice(2).map(spool.decodeField);
  const num = (value) => value !== undefined && value !== '' && Number.isFinite(+value) ? +value : NaN;
  return {
    stamp,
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
  let openedMs = 0;
  let clockOffsetMs = 0;
  let stamp = null;
  const rows = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('H\t')) {
      const parts = line.split('\t');
      runId = parts[1] || '';
      producerId = parts[2] || '';
      role = parts[3] || '';
      openedMs = Number(parts[5]) || 0;
      clockOffsetMs = Number(parts[6]) || 0;
    } else if (line.startsWith('S\t')) {
      stamp = stampFrom(line.split('\t').slice(1));
    } else if (line.startsWith('R\t')) {
      rows.push(rowFrom(line, stamp, openedMs, clockOffsetMs));
    }
  }
  return { header: { runId, producerId, role, openedMs }, rows, bytes, openedMs, clockOffsetMs };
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

module.exports = { readV3, rowsFromGzip, rowsFromLines };
