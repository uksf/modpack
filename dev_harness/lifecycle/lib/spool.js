const fs = require('fs');
const path = require('path');

function lz4Block(input, size) {
  const out = Buffer.alloc(size);
  let ip = 0;
  let op = 0;
  while (ip < input.length) {
    const token = input[ip++];
    let literal = token >> 4;
    if (literal === 15) {
      let extra;
      do { extra = input[ip++]; literal += extra; } while (extra === 255);
    }
    input.copy(out, op, ip, ip + literal);
    ip += literal;
    op += literal;
    if (ip >= input.length) break;
    const offset = input[ip] | (input[ip + 1] << 8);
    ip += 2;
    let match = (token & 15) + 4;
    if ((token & 15) === 15) {
      let extra;
      do { extra = input[ip++]; match += extra; } while (extra === 255);
    }
    let from = op - offset;
    for (let n = 0; n < match; n++) out[op++] = out[from++];
  }
  if (op !== size) throw new Error(`lz4 size ${op} != ${size}`);
  return out;
}

function decompress(block) {
  const size = block.readUInt32LE(0);
  return lz4Block(block.subarray(4), size);
}

const DAY_MS = 86400000;
const HALF_DAY_MS = 12 * 3600 * 1000;

function readHeader(buf, offset) {
  if (buf.subarray(offset, offset + 8).toString('latin1') !== 'UKSFCOL1') throw new Error('bad magic');
  const openedMs = Number(buf.readBigUInt64LE(offset + 16));
  let cursor = offset + 8 + 16;
  const readStr = () => {
    const len = buf.readUInt16LE(cursor);
    cursor += 2;
    const text = buf.subarray(cursor, cursor + len).toString('utf8');
    cursor += len;
    return text;
  };
  const runId = readStr();
  const producerId = readStr();
  const role = readStr();
  return { end: cursor, runId, producerId, role, openedMs };
}

function decodeField(text) {
  if (text.charCodeAt(0) === 0x1e) return JSON.parse(text.slice(1));
  return text;
}

function stampValue(parts) {
  const numbers = parts.map(Number);
  if (numbers.length === 5 && numbers.every(Number.isFinite) && numbers[0] >= 1970 && numbers[1] >= 1 && numbers[1] <= 12 && numbers[2] >= 1 && numbers[2] <= 31 && numbers[3] >= 0 && numbers[3] <= 86399 && numbers[4] >= 0 && numbers[4] <= 999) {
    return { ms: Date.UTC(numbers[0], numbers[1] - 1, numbers[2]) + numbers[3] * 1000 + numbers[4], absolute: true };
  }
  if (numbers.length === 1) return { ms: numbers[0], absolute: false };
  if (numbers.length === 2) return { ms: numbers[0] * 1000 + numbers[1], absolute: false };
  return { ms: ((numbers[0] * 60 + numbers[1]) * 60 + numbers[2]) * 1000 + (numbers[3] || 0), absolute: false };
}

function correctTime(rows) {
  let extra = 0;
  let prev = null;
  for (const row of rows) {
    const offset = row.clockOffsetMs || 0;
    if (row.absolute) {
      row.t = row.stamp + offset;
      continue;
    }
    const openedMs = row.openedMs || 0;
    const openedDay = Math.floor(openedMs / DAY_MS) * DAY_MS;
    if (prev && openedDay !== prev.openedDay) extra = 0;
    if (prev && openedDay === prev.openedDay && row.stamp < prev.stamp - HALF_DAY_MS) extra += DAY_MS;
    row.t = openedDay + row.stamp + extra + offset;
    prev = { stamp: row.stamp, openedDay };
  }
  return rows;
}

function rowsFromSegment(file) {
  const buf = fs.readFileSync(file);
  const header = readHeader(buf, 0);
  const rows = [];
  let cursor = header.end;
  const end = buf.length - 52;
  while (cursor + 8 <= end) {
    const len = buf.readUInt32LE(cursor);
    if (len > 4 * 1024 * 1024 || cursor + 8 + len > end) break;
    const payload = buf.subarray(cursor + 8, cursor + 8 + len);
    cursor += 8 + len;
    const text = decompress(payload).toString('utf8');
    let stamp = { ms: null, absolute: false };
    for (const line of text.split('\n')) {
      if (line.startsWith('S\t')) {
        stamp = stampValue(line.split('\t').slice(1));
      }
      if (line.startsWith('R\t')) {
        const raw = line.split('\t');
        const numericKind = Number(raw[1]);
        const fields = raw.slice(2).map(decodeField);
        const num = (value) => typeof value === 'number' ? value : (typeof value === 'string' && value !== '' ? +value : NaN);
        rows.push({
          stamp: stamp.ms, absolute: stamp.absolute, openedMs: header.openedMs,
          kind: Number.isFinite(numericKind) ? numericKind : raw[1],
          id: typeof fields[0] === 'string' ? fields[0] : raw[2],
          fields,
          pos: [num(fields[1]), num(fields[2]), num(fields[3])],
          dir: [num(fields[4]), num(fields[5]), num(fields[6])],
          vel: [num(fields[7]), num(fields[8]), num(fields[9])],
          anim: fields[10], stance: fields[11], parent: fields[12], flags: fields[13],
        });
      }
    }
  }
  correctTime(rows);
  return { header, rows, bytes: buf.length, openedMs: header.openedMs };
}

function readRun(dir) {
  const lines = require('./spool_lines');
  if (lines.producerDirs(dir).some(producer => fs.readdirSync(producer).some(name => name.endsWith('.seg.gz')))) return lines.readSpool(dir);
  const producers = [];
  if (!fs.existsSync(dir)) return producers;
  for (const run of fs.readdirSync(dir)) {
    const runDir = path.join(dir, run);
    if (run === 'quarantine' || !fs.statSync(runDir).isDirectory()) continue;
    for (const producer of fs.readdirSync(runDir)) {
      const producerDir = path.join(runDir, producer);
      if (!fs.statSync(producerDir).isDirectory()) continue;
      const segments = fs.readdirSync(producerDir).filter(name => name.endsWith('.seg')).sort();
      const parsed = segments.map(name => ({ name, ...rowsFromSegment(path.join(producerDir, name)) }));
      const manifestPath = path.join(producerDir, 'manifest.json');
      const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
      const offsets = new Map((manifest?.segments || []).map(segment => [segment.name, segment.clockOffsetMs || 0]));
      const rows = [];
      for (const segment of parsed) {
        const offset = offsets.get(segment.name) || 0;
        for (const row of segment.rows) row.clockOffsetMs = offset;
        rows.push(...segment.rows);
      }
      correctTime(rows);
      producers.push({
        runId: run,
        producerId: producer,
        rows,
        bytes: parsed.reduce((sum, segment) => sum + segment.bytes, 0),
        segments,
        manifest,
      });
    }
  }
  return applyHandoffs(producers);
}

function applyHandoffs(producers) {
  for (const runId of new Set(producers.map(producer => producer.runId))) {
    const run = producers.filter(producer => producer.runId === runId);
    const handoffs = new Map();
    for (const producer of run) {
      for (const row of producer.rows) {
        if (row.kind !== 12) continue;
        const list = handoffs.get(row.id) || [];
        list.push({ stamp: row.t, producerId: producer.producerId });
        handoffs.set(row.id, list);
      }
    }
    for (const list of handoffs.values()) list.sort((a, b) => a.stamp - b.stamp);
    for (const producer of run) {
      producer.rows = producer.rows.filter(row => {
        if (row.kind !== 0) return true;
        const list = handoffs.get(row.id) || [];
        let owner;
        for (const handoff of list) {
          if (handoff.stamp >= row.t) break;
          owner = handoff.producerId;
        }
        return owner === undefined || owner === producer.producerId;
      });
    }
  }
  return producers;
}

function stateAt(rows, id, stamp, intervalMs) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) throw new RangeError('intervalMs must be positive');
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
    for (const pos of candidates) {
      const dx = row.pos[0] - pos[0];
      const dy = row.pos[1] - pos[1];
      const dz = row.pos[2] - pos[2];
      best = Math.min(best, Math.hypot(dx, dy, dz));
    }
    if (best < Infinity) {
      max = Math.max(max, best);
      compared += 1;
    }
  }
  return { maxMetres: max, compared };
}

module.exports = { decompress, rowsFromSegment, readRun, stateAt, maxError, correctTime, stampValue, decodeField, applyHandoffs };
