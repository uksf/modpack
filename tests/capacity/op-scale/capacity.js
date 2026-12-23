const HOUR_MS = 3600e3;
const MB = 1e6;
const WARM_UP_MS = 5 * 60e3;
const OPERATION_HOURS = 3.5;

const round = (value, places) => Number(value.toFixed(places));
const sum = values => values.reduce((total, value) => total + value, 0);

function byProducer(items) {
  const groups = {};
  for (const item of items) (groups[item.producerId] ||= []).push(item);
  return groups;
}

function storage(items) {
  return Object.fromEntries(Object.entries(byProducer(items)).map(([id, own]) => [id, { bytes: sum(own.map(item => item.bytes)), segments: own.length }]));
}

function missingSegments(segments) {
  const numbers = new Set(segments.map(segment => segment.segNo));
  const missing = [];
  for (let number = 1; number <= Math.max(0, ...numbers); number++) if (!numbers.has(number)) missing.push(number);
  return missing;
}

function rowsByKind(segments) {
  const rows = {};
  for (const segment of segments) {
    for (const [kind, count] of Object.entries(segment.kinds)) rows[kind] = (rows[kind] || 0) + count;
  }
  return rows;
}

function bytesPerHour(segments, fromMs, toMs) {
  const steady = segments.filter(segment => segment.openedMs >= fromMs && segment.openedMs <= toMs).sort((left, right) => left.openedMs - right.openedMs);
  if (steady.length < 2) return null;
  const closed = steady.slice(0, -1);
  return sum(closed.map(segment => segment.bytes)) * HOUR_MS / (steady.at(-1).openedMs - steady[0].openedMs);
}

function frameRates(samples, role) {
  const own = samples.map(sample => sample.roles[role]).filter(Boolean);
  return { average: round(sum(own.map(item => item.fpsAverage)) / own.length, 1), minimum: Math.min(...own.map(item => item.fpsMinimum)) };
}

function shotsPerHour(samples) {
  const shots = sample => sum(Object.values(sample.roles).map(role => role.shots));
  const first = samples[0];
  const last = samples.at(-1);
  return last.atMs > first.atMs ? Math.round((shots(last) - shots(first)) * HOUR_MS / (last.atMs - first.atMs)) : null;
}

function largestBacklog(samples) {
  const backlogs = samples.map(sample => ({
    minute: sample.minute,
    bytes: sum(Object.values(sample.waiting).map(item => item.bytes)),
    segments: sum(Object.values(sample.waiting).map(item => item.segments)),
  }));
  return backlogs.reduce((largest, item) => (item.bytes > largest.bytes ? item : largest));
}

function summarise({ segments, samples, startMs, endMs }) {
  const groups = byProducer(segments);
  const hourly = Object.values(groups).map(own => bytesPerHour(own, startMs + WARM_UP_MS, endMs));
  const known = hourly.length > 0 && hourly.every(rate => rate !== null);
  const mbPerHour = known ? sum(hourly) / MB : null;
  return {
    rowsByKind: rowsByKind(segments),
    producers: Object.fromEntries(Object.entries(groups).map(([id, own], index) => [id, {
      bytes: sum(own.map(segment => segment.bytes)),
      segments: own.length,
      missing: missingSegments(own),
      steadyMbPerHour: hourly[index] === null ? null : round(hourly[index] / MB, 2),
    }])),
    totalBytes: sum(segments.map(segment => segment.bytes)),
    steadyMbPerHour: known ? round(mbPerHour, 2) : null,
    operationMb: known ? round(mbPerHour * OPERATION_HOURS, 1) : null,
    largestBacklog: largestBacklog(samples),
    shotsPerHour: shotsPerHour(samples),
    droppedBeforeStop: Object.fromEntries(Object.keys(samples[0].roles).map(role => [role, Math.max(...samples.map(sample => sample.roles[role].droppedRows))])),
    fps: Object.fromEntries(Object.keys(samples[0].roles).filter(role => role !== 'player').map(role => [role, frameRates(samples, role)])),
    mostLivingAi: Object.fromEntries(Object.keys(samples[0].roles).map(role => [role, Math.max(...samples.map(sample => sample.roles[role].livingAi))])),
  };
}

function toCsv(samples) {
  const roles = Object.keys(samples[0].roles);
  const fields = ['producerId', 'livingAi', 'fpsAverage', 'fpsMinimum', 'shots', 'droppedRows'];
  const stores = ['archiveBytes', 'archiveSegments', 'spoolBytes', 'spoolSegments'];
  const header = ['minute', 'vehicles', ...roles.flatMap(role => [...fields, ...stores].map(field => `${role} ${field}`))];
  const lines = samples.map(sample => [sample.minute, sample.roles.server.vehicles, ...roles.flatMap(role => {
    const own = sample.roles[role];
    const stored = [sample.archive, sample.spool].flatMap(store => {
      const item = store[own.producerId] || { bytes: 0, segments: 0 };
      return [item.bytes, item.segments];
    });
    return [...fields.map(field => own[field]), ...stored];
  })]);
  return `${[header, ...lines].map(line => line.join(',')).join('\n')}\n`;
}

module.exports = { storage, summarise, toCsv };
