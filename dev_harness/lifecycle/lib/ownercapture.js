const fs = require('fs');
const { scoreGroups, targets } = require('./accuracy');

const percentile = (values, fraction) => values.length ? values.slice().sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * fraction) - 1)] : null;
const stampMs = stamp => Date.UTC(stamp[0], stamp[1] - 1, stamp[2]) + stamp[3] * 1000 + stamp[4];
const OFF_WINDOW_SLACK_MS = 100;
const SAME_FRAME_MS = 50;
const MOUNTED_KIND = 40;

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

function readMachine(file) {
  const machine = { file, role: null, slot: null, runId: null, producerId: null, windows: [], fps: [], truth: [], local: [], complete: {}, restartErrors: [], resumed: null };
  for (const { tag, words, data } of records(file)) {
    if (tag === 'CAPTURE') [machine.role, machine.slot, machine.runId, machine.producerId] = words;
    else if (tag === 'WINDOW') machine.windows.push({ stage: +words[2], tick: +words[3], ms: stampMs(parseJson(words[4]) || []) });
    else if (tag === 'RESTART') machine.restartErrors.push(words.join(' '));
    else if (tag === 'RESUMED') machine.resumed = words[2];
    else if (tag === 'BEGIN') machine.complete[words[3]] = { expected: +words[2], ended: false };
    else if (tag === 'END' && machine.complete[words[3]]?.expected === +words[2]) machine.complete[words[3]].ended = true;
    else if (tag === 'FPS' && data) machine.fps.push(data);
    else if (tag === 'LOCAL' && data) machine.local.push(data);
    else if (tag === 'TRUTH' && data) {
      const [stamp, kind, id, position, velocity, direction, animation, stage, playerDistance] = data;
      machine.truth.push({ time: stampMs(stamp), kind, id, position: position.map(Number), velocity, direction, animation, stage, playerDistance });
    }
  }
  for (const [key, list] of [['fps', machine.fps], ['truth', machine.truth]]) if (machine.complete[key]) machine.complete[key].actual = list.length;
  return machine;
}

function stageAt(windows, time) {
  let stage = -1;
  for (const window of windows) if (window.ms <= time) stage = window.stage;
  return stage;
}

function samplesFor(machine, producers) {
  const producer = producers.find(p => p.runId === machine.runId && p.producerId === machine.producerId);
  if (!producer) return null;
  return producer.rawRows.filter(row => (row.kind === 0 || row.kind === MOUNTED_KIND) && Number.isFinite(row.stamp)).map(row => {
    if (row.kind === MOUNTED_KIND) return { kind: MOUNTED_KIND, time: row.stamp, id: row.id, stage: stageAt(machine.windows, row.stamp) };
    const offset = row.fields.length === 14 ? 10 : 7;
    return { kind: 0, time: row.stamp, id: row.id, position: row.pos, velocity: row.fields.slice(offset, offset + 3).map(Number), stage: stageAt(machine.windows, row.stamp) };
  });
}

function sameFrameErrors(truth, samples) {
  const errors = [];
  const byId = new Map();
  for (const frame of truth) (byId.get(frame.id) || byId.set(frame.id, []).get(frame.id)).push(frame);
  for (const list of byId.values()) list.sort((a, b) => a.time - b.time);
  for (const sample of samples) {
    const list = byId.get(sample.id) || [];
    let low = 0, high = list.length;
    while (low < high) { const mid = (low + high) >> 1; if (list[mid].time < sample.time) low = mid + 1; else high = mid; }
    const best = [list[low - 1], list[low]].filter(Boolean).sort((a, b) => Math.abs(a.time - sample.time) - Math.abs(b.time - sample.time))[0];
    if (!best || Math.abs(best.time - sample.time) > SAME_FRAME_MS) continue;
    const dt = (sample.time - best.time) / 1000;
    errors.push(Math.hypot(...sample.position.map((value, axis) => value - (best.position[axis] + best.velocity[axis] * dt))));
  }
  return { count: errors.length, p99: percentile(errors, 0.99), max: errors.length ? Math.max(...errors) : null };
}

function report(machine, samples) {
  const last = machine.windows.at(-1)?.stage ?? -1;
  const onStages = [...new Set(machine.windows.filter(w => w.stage % 2 === 1 && w.stage < last).map(w => w.stage))];
  const offEdges = machine.windows.filter(w => w.stage % 2 === 0 && w.stage < last);
  const offRows = samples.filter(s => s.stage % 2 === 0 && s.stage < last && s.stage >= 0 && s.time > offEdges.find(w => w.stage === s.stage).ms + OFF_WINDOW_SLACK_MS);
  const onRows = samples.filter(s => onStages.includes(s.stage));
  const onSamples = onRows.filter(s => s.kind !== MOUNTED_KIND);
  const truthIds = [...new Set(machine.truth.map(f => f.id))];
  const truthOn = machine.truth.filter(f => onStages.includes(f.stage));
  const scores = truthIds.map(id => {
    const kind = machine.truth.find(f => f.id === id).kind;
    const groups = onStages.map(stage => ({ frames: truthOn.filter(f => f.id === id && f.stage === stage), samples: onSamples.filter(s => s.id === id && s.stage === stage) }));
    return { id, kind, rows: groups.reduce((sum, g) => sum + g.samples.length, 0), linear: scoreGroups(groups, targets[kind] ? kind : 'infantry', 'capture').find(row => row.method === 'linear') };
  });
  const sampledIds = new Set(onRows.map(s => s.id));
  return {
    role: machine.role, slot: machine.slot, producerId: machine.producerId, onStages,
    units: sampledIds.size,
    missing: machine.local.filter(([id]) => !sampledIds.has(id)),
    unlisted: [...sampledIds].filter(id => !machine.local.some(([localId]) => localId === id)),
    rowsPerOnWindow: onStages.map(stage => onRows.filter(s => s.stage === stage).length),
    offRows: offRows.length,
    sameFrame: sameFrameErrors(truthOn, onSamples),
    scores,
  };
}

module.exports = { records, readMachine, samplesFor, stageAt, sameFrameErrors, report, stampMs };
