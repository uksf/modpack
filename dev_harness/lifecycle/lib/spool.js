const DAY_MS = 86400000;
const HALF_DAY_MS = 12 * 3600 * 1000;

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

module.exports = { stateAt, maxError, correctTime, stampValue, decodeField, applyHandoffs };
