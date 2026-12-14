const fs = require('fs');

function stampMs(stamp) {
  if (stamp.length >= 4) return ((stamp[0] * 60 + stamp[1]) * 60 + stamp[2]) * 1000 + stamp[3];
  return stamp[0] * 3600000 + stamp[1];
}

function percentile(values, fraction) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}

function* lines(file) {
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  let pending = '';
  try {
    for (let n; (n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0;) {
      pending += buffer.toString('latin1', 0, n);
      const parts = pending.split('\n');
      pending = parts.pop();
      yield* parts;
    }
    if (pending) yield pending;
  } finally { fs.closeSync(fd); }
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function* records(file) {
  for (const line of lines(file)) {
    const match = line.match(/\[LCOWNER\] ([A-Z]+) (.*?)\s*$/);
    if (!match) continue;
    const [, tag, rest] = match;
    yield rest.startsWith('[') ? { tag, words: [], data: parseJson(rest) } : { tag, words: rest.split(' '), data: null };
  }
}

function parse(files, target, seconds) {
  const machines = [];
  for (const file of files) {
    if (!file || !fs.existsSync(file)) continue;
    let current = null;
    const entries = {};
    const entryFor = (role, slot) => entries[`${role}:${slot}`] ||= { role, slot, rows: [], fps: [], times: [], ticks: {}, complete: {} };
    const tables = { ROW: ['on', 'rows'], FPS: ['fps', 'fps'], TIME: ['times', 'times'] };
    for (const { tag, words, data } of records(file)) {
      const [role, slot, count, value] = words;
      if (tag === 'BENCH') {
        entryFor(role, slot).benchmark = { units: +count, iterations: 2000, elapsedSeconds: +value, microsecondsPerUnit: +count ? +value * 1e6 / (2000 * +count) : null };
      } else if (tag === 'WINDOW') {
        entryFor(role, slot).ticks[count] = +value;
      } else if ((tag === 'BEGIN' || tag === 'END') && ['on', 'fps', 'times'].includes(value)) {
        const entry = entryFor(role, slot);
        if (tag === 'BEGIN') current = { entry, window: value, count: +count };
        else if (current && current.entry === entry && current.window === value && current.count === +count) {
          entry.complete[value] = entry[value === 'on' ? 'rows' : value].length === +count;
          current = null;
        }
      } else if (tables[tag] && current && tables[tag][0] === current.window) {
        if (data === null) current.entry.complete.invalid = true;
        else current.entry[tables[tag][1]].push(tag === 'ROW' ? [data[0], data[1], data[9] ?? null] : data);
      }
    }
    for (const entry of Object.values(entries)) {
      const stages = Object.keys(entry.ticks).map(Number).sort((a, b) => a - b);
      const alternating = stages.length > 4;
      const measuredSeconds = alternating ? stages.filter(stage => stage % 2 === 1 && entry.ticks[stage + 1] !== undefined).reduce((sum, stage) => sum + entry.ticks[stage + 1] - entry.ticks[stage], 0) : entry.ticks[2] > entry.ticks[1] ? entry.ticks[2] - entry.ticks[1] : seconds;
      const units = {};
      for (const row of entry.rows) {
        const time = stampMs(row[0]);
        (units[row[1]] ||= []).push([time, row[2]]);
      }
      const details = Object.fromEntries(Object.entries(units).map(([id, times]) => {
        const gaps = times.slice(1).map((time, i) => time[1] === times[i][1] ? (time[0] - times[i][0] + 86400000) % 86400000 : null).filter(gap => gap !== null);
        return [id, { rows: times.length, rate: times.length / measuredSeconds, target, monotonic: gaps.every(gap => gap > 0 && gap < 43200000), maxGapMs: gaps.length ? Math.max(...gaps) : null }];
      }));
      const fps = {};
      for (const window of new Set(['on', 'off', 'off1', 'off2', ...entry.fps.map(row => row[0])])) {
        const samples = entry.fps.filter(row => row[0] === window);
        fps[window] = samples.length ? { samples: samples.length, mean: samples.reduce((n, row) => n + row[1], 0) / samples.length, min: Math.min(...samples.map(row => row[2])) } : null;
        if (samples.length && entry.times.length) fps[window].p5 = percentile(samples.map(row => row[1]), 0.05);
      }
      const values = Object.values(details);
      const times = entry.times.map(row => row[0]);
      const summary = { unitCount: values.length, rows: entry.rows.length, rate: values.length ? entry.rows.length / measuredSeconds / values.length : 0, maxGapMs: values.length ? Math.max(...values.map(unit => unit.maxGapMs ?? 0)) : null, monotonic: values.every(unit => unit.monotonic) };
      const handlerMs = !entry.benchmark && times.length ? { samples: times.length, mean: times.reduce((a, b) => a + b, 0) / times.length, p99: percentile(times, 0.99), max: Math.max(...times) } : null;
      const paired = alternating ? Array.from({ length: Math.floor(stages.length / 2) }, (_, i) => fps[`on${i + 1}`] && fps[`off${i + 1}`] ? fps[`on${i + 1}`].mean - fps[`off${i + 1}`].mean : null).filter(value => value !== null) : [];
      const pooled = {};
      for (const window of ['on', 'off']) {
        const samples = entry.fps.filter(row => new RegExp(`^${window}\\d+$`).test(row[0]));
        if (samples.length) pooled[window] = { samples: samples.length, mean: samples.reduce((sum, row) => sum + row[1], 0) / samples.length, p5: percentile(samples.map(row => row[1]), 0.05), min: Math.min(...samples.map(row => row[1])) };
      }
      const scheduler = entry.times.length && entry.times[0].length >= 4 ? { unitsPerFrame: entry.times.reduce((sum, row) => sum + row[1], 0) / entry.times.length, late: entry.times.reduce((sum, row) => sum + row[2], 0), [entry.benchmark ? 'deferred' : 'skipped']: entry.times.reduce((sum, row) => sum + row[3], 0) } : null;
      machines.push({ file, role: entry.role, slot: entry.slot, units: details, summary, measuredSeconds, fps, pooled, paired: paired.length ? { mean: paired.reduce((a, b) => a + b, 0) / paired.length, min: Math.min(...paired), max: Math.max(...paired), count: paired.length } : null, handlerMs, scheduler, benchmark: entry.benchmark ?? null, complete: entry.complete });
    }
  }
  return machines;
}

module.exports = { parse, records };
