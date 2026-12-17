const targets = { infantry: [0.25, 0.75], ground: [0.5, 1.5], helicopter: [1, 3], jet: [2, 6] };
const methods = ['hold', 'linear', 'hermite', 'extrapolate'];

const percentile = (values, fraction) => values.length ? values.slice().sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * fraction) - 1)] : null;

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
    const values = errors[method];
    const p95 = percentile(values, 0.95), p99 = percentile(values, 0.99), max = values.length ? Math.max(...values) : null;
    return { class: kind, rate, method, count: values.length, p95, p99, max, pass: values.length ? p95 <= targets[kind][0] && p99 <= targets[kind][1] : null };
  });
}

const PATH_WINDOW_MS = 2000;
const MOVE_EPSILON_M = 1e-4;

function distinctPositions(samples) {
  return samples.filter((sample, i) => i === 0 || Math.hypot(...sample.position.map((value, axis) => value - samples[i - 1].position[axis])) > MOVE_EPSILON_M);
}

function toSegment(point, a, b) {
  const ab = b.map((value, axis) => value - a[axis]);
  const length = ab.reduce((sum, value) => sum + value * value, 0);
  const u = length ? Math.max(0, Math.min(1, ab.reduce((sum, value, axis) => sum + value * (point[axis] - a[axis]), 0) / length)) : 0;
  return Math.hypot(...point.map((value, axis) => value - (a[axis] + ab[axis] * u)));
}

function scorePath(groups, kind) {
  if (!targets[kind]) throw new Error(`unknown class ${kind}`);
  const errors = [];
  for (const { frames, samples } of groups) {
    const kept = distinctPositions(samples);
    let i = 0, start = 0;
    for (const frame of frames) {
      while (i + 1 < kept.length && kept[i + 1].time <= frame.time) i++;
      const a = kept[i], b = kept[i + 1];
      if (!a || !b || frame.time <= a.time || frame.time >= b.time) continue;
      const replayed = estimate(a, b, frame.time, 'linear');
      while (start < frames.length && frames[start].time < frame.time - PATH_WINDOW_MS) start++;
      let best = Infinity;
      for (let j = start; j + 1 < frames.length && frames[j].time <= frame.time + PATH_WINDOW_MS; j++) best = Math.min(best, toSegment(replayed, frames[j].position, frames[j + 1].position));
      if (Number.isFinite(best)) errors.push(best);
    }
  }
  const p95 = percentile(errors, 0.95), p99 = percentile(errors, 0.99);
  return { class: kind, count: errors.length, p95, p99, max: errors.length ? Math.max(...errors) : null, pass: errors.length ? p95 <= targets[kind][0] && p99 <= targets[kind][1] : null };
}

module.exports = { targets, methods, percentile, decimate, scoreGroups, distinctPositions, scorePath };
