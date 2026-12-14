const fs = require('fs');

const targets = { infantry: [0.25, 0.75], ground: [0.5, 1.5], helicopter: [1, 3], jet: [2, 6] };
const methods = ['hold', 'linear', 'hermite', 'extrapolate'];

function decimate(frames, rate) {
  if (!(rate > 0) || frames.length < 2) return [];
  const kept = [];
  let index = 0;
  for (let k = 0; frames[0].time + k * 1000 / rate <= frames.at(-1).time; k++) {
    const grid = frames[0].time + k * 1000 / rate;
    while (index + 1 < frames.length && frames[index + 1].time <= grid) index++;
    if (kept.at(-1) !== frames[index]) kept.push(frames[index]);
  }
  return kept;
}

function estimate(a, b, time, method) {
  const duration = (b.time - a.time) / 1000;
  const elapsed = (time - a.time) / 1000;
  const u = elapsed / duration;
  return a.position.map((x, i) => {
    if (method === 'hold') return x;
    if (method === 'extrapolate') return x + a.velocity[i] * elapsed;
    if (method === 'linear') return x + (b.position[i] - x) * u;
    if (method === 'hermite') return (2 * u ** 3 - 3 * u ** 2 + 1) * x + (u ** 3 - 2 * u ** 2 + u) * duration * a.velocity[i] + (-2 * u ** 3 + 3 * u ** 2) * b.position[i] + (u ** 3 - u ** 2) * duration * b.velocity[i];
    throw new Error(`unknown method ${method}`);
  });
}

function scoreGroups(groups, kind, rate) {
  if (!targets[kind]) throw new Error(`unknown class ${kind}`);
  const errors = Object.fromEntries(methods.map(method => [method, []]));
  for (const { frames, samples } of groups) {
  let i = 0;
  for (const frame of frames) {
    while (i + 1 < samples.length && samples[i + 1].time <= frame.time) i++;
    const a = samples[i], b = samples[i + 1];
    if (!a || !b || frame.time <= a.time || frame.time >= b.time) continue;
    for (const method of methods) {
      const position = estimate(a, b, frame.time, method);
      errors[method].push(Math.hypot(...position.map((value, axis) => value - frame.position[axis])));
    }
  }
  }
  return methods.map(method => {
    const values = errors[method].sort((a, b) => a - b);
    const percentile = p => values.length ? values[Math.ceil(values.length * p) - 1] : null;
    const p95 = percentile(0.95), p99 = percentile(0.99), max = values.at(-1) ?? null;
    return { class: kind, rate, method, count: values.length, p95, p99, max, pass: values.length ? p95 <= targets[kind][0] && p99 <= targets[kind][1] : null };
  });
}

function score(frames, samples, kind, rate) {
  return scoreGroups([{ frames, samples }], kind, rate);
}

function analyze(logs) {
  return logs.flatMap(({ class: kind, truth, scheduler = [] }) => [10, 20].flatMap(rate => [
    ...score(truth, decimate(truth, rate), kind, rate).map(row => ({ source: 'grid', ...row })),
    ...score(truth, scheduler.filter(row => row.rate === rate), kind, rate).map(row => ({ source: 'scheduler', ...row })),
  ]));
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node accuracy.js <truth-and-scheduler.json>'); process.exit(2); }
  console.log(JSON.stringify(analyze(JSON.parse(fs.readFileSync(file, 'utf8'))), null, 2));
}

module.exports = { targets, methods, decimate, estimate, score, scoreGroups, analyze };
