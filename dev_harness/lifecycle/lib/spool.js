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

function readHeader(buf, offset) {
  if (buf.subarray(offset, offset + 8).toString('latin1') !== 'UKSFCOL1') throw new Error('bad magic');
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
  return { end: cursor, runId, producerId, role };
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
    let stamp = null;
    for (const line of text.split('\n')) {
      if (line.startsWith('S\t')) {
        const parts = line.split('\t').slice(1).map(Number);
        if (parts.length === 1) stamp = parts[0];
        else if (parts.length === 2) stamp = parts[0] * 1000 + parts[1];
        else stamp = ((parts[0] * 60 + parts[1]) * 60 + parts[2]) * 1000 + parts[3];
      }
      if (line.startsWith('R\t')) {
        const field = line.split('\t');
        const numericKind = Number(field[1]);
        rows.push({
          stamp, kind: Number.isFinite(numericKind) ? numericKind : field[1], id: field[2], fields: field.slice(2),
          pos: [+field[3], +field[4], +field[5]],
          dir: [+field[6], +field[7], +field[8]],
          vel: [+field[9], +field[10], +field[11]],
          anim: field[12], stance: field[13], parent: field[14], flags: field[15],
        });
      }
    }
  }
  return { header, rows, bytes: buf.length };
}

function readRun(dir) {
  const producers = [];
  if (!fs.existsSync(dir)) return producers;
  for (const run of fs.readdirSync(dir)) {
    const runDir = path.join(dir, run);
    if (run === 'quarantine' || !fs.statSync(runDir).isDirectory()) continue;
    for (const producer of fs.readdirSync(runDir)) {
      const producerDir = path.join(runDir, producer);
      if (!fs.statSync(producerDir).isDirectory()) continue;
      const segments = fs.readdirSync(producerDir).filter(name => name.endsWith('.seg')).sort();
      const parsed = segments.map(name => rowsFromSegment(path.join(producerDir, name)));
      const manifestPath = path.join(producerDir, 'manifest.json');
      producers.push({
        runId: run,
        producerId: producer,
        rows: parsed.flatMap(segment => segment.rows),
        bytes: parsed.reduce((sum, segment) => sum + segment.bytes, 0),
        segments,
        manifest: fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null,
      });
    }
  }
  for (const runId of new Set(producers.map(producer => producer.runId))) {
    const run = producers.filter(producer => producer.runId === runId);
    const handoffs = new Map();
    for (const producer of run) {
      for (const row of producer.rows) {
        if (row.kind !== 12) continue;
        const list = handoffs.get(row.id) || [];
        list.push({ stamp: row.stamp, producerId: producer.producerId });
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
          if (handoff.stamp >= row.stamp) break;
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

module.exports = { decompress, rowsFromSegment, readRun, stateAt, maxError };
