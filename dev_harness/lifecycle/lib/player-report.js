const fs = require('fs'), readline = require('readline');
const { decimate, scoreGroups } = require('./o1');

const percentile = (values, p) => values.length ? values.slice().sort((a, b) => a - b)[Math.ceil(values.length * p) - 1] : null;
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]) || 1)))) * 180 / Math.PI;

async function read(file) {
  const truth = [], rows = [], fps = [], complete = {};
  const stream = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'latin1' }), crlfDelay: Infinity });
  for await (const line of stream) {
    const marker = line.match(/\[LCOWNER\] (BEGIN|END) \S+ \S+ (\d+) (truth|on|fps)/);
    if (marker) {
      const [, state, count, kind] = marker;
      if (state === 'BEGIN') complete[kind] = { expected: +count, ended: false };
      else if (complete[kind]?.expected === +count) complete[kind].ended = true;
    }
    const match = line.match(/\[LCOWNER\] (TRUTH|ROW|FPS) (\[.*\])\s*$/);
    if (!match) continue;
    const data = JSON.parse(match[2]);
    if (match[1] === 'TRUTH') {
      const [time, kind, id, position, velocity, direction, animation, stage, playerDistance] = data;
      truth.push({ time, kind, id, position: position.map(Number), velocity, direction, animation, stage, playerDistance });
    } else if (match[1] === 'ROW') rows.push({ time: data[8], id: data[1], position: data[2].map(Number), velocity: data[4], stage: data[9] });
    else fps.push(data);
  }
  for (const [key, data] of Object.entries({ truth, on: rows, fps })) if (complete[key]) complete[key].actual = data.length;
  return { truth, rows, fps, complete };
}

function proof(frames) {
  let metres = 0, turns = 0, maxTurn = 0, lastTurn = -Infinity;
  const animations = new Set();
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    animations.add(f.animation.toLowerCase());
    if (i && f.stage === frames[i - 1].stage) metres += distance(f.position, frames[i - 1].position);
    for (let j = i - 1; j >= 0 && f.time - frames[j].time <= 500 && f.stage === frames[j].stage; j--) {
      const change = angle(f.direction, frames[j].direction);
      maxTurn = Math.max(maxTurn, change);
      if (change > 90 && f.time - lastTurn >= 500) { turns++; lastTurn = f.time; break; }
    }
  }
  const states = [...animations];
  const sprint = states.some(a => /sprint|amovpercmeva/.test(a));
  const crouch = states.some(a => /pknl/.test(a));
  const prone = states.some(a => /ppne/.test(a));
  return { metres, turnsOver90InHalfSecond: turns, maxTurnInHalfSecond: maxTurn, sprint, crouch, prone, animations: states, pass: metres > 300 && turns >= 10 && sprint && crouch && prone };
}

function steps(frames, within = () => true) {
  const values = [];
  for (let i = 1; i < frames.length; i++) if (frames[i].stage === frames[i - 1].stage && within(frames[i]) && within(frames[i - 1])) values.push(distance(frames[i].position, frames[i - 1].position));
  return { frames: values.length, median: percentile(values, 0.5), p99: percentile(values, 0.99), zeroShare: values.length ? values.filter(x => x < 0.00005).length / values.length : null, distanceMedian: percentile(frames.map(f => f.playerDistance).filter(Number.isFinite), 0.5), distanceP99: percentile(frames.map(f => f.playerDistance).filter(Number.isFinite), 0.99) };
}

function phases(frames) {
  let lastStance = '', lastChange = -Infinity, start = 0;
  return frames.map((f, i) => {
    const stance = f.animation.toLowerCase().match(/p(erc|knl|pne)/)?.[0] || '';
    if (stance && lastStance && stance !== lastStance) lastChange = f.time;
    if (stance) lastStance = stance;
    while (start < i && (frames[start].stage !== f.stage || f.time - frames[start].time > 500)) start++;
    const turn = angle(f.direction, frames[start].direction) > 30;
    return { ...f, sprint: /sprint|amovpercmeva/i.test(f.animation), turn, stanceChange: f.time - lastChange <= 500 };
  });
}

function fpsReport(fps) {
  const windows = {};
  for (const [window, value, , , delta] of fps) (windows[window] ||= []).push({ value, delta });
  const summary = values => ({ samples: values.length, mean: values.length ? values.reduce((a, b) => a + b.value, 0) / values.length : null, p5: percentile(values.map(v => v.value), 0.05), min: values.length ? Math.min(...values.map(v => v.value)) : null });
  const pooled = Object.fromEntries(['off', 'on'].map(name => [name, summary(Object.entries(windows).filter(([w]) => w.startsWith(name)).flatMap(([, values]) => values))]));
  const pairs = [];
  for (let i = 1; i <= 6; i++) {
    const [before, on, after] = [windows[`off${i}`], windows[`on${i}`], windows[`off${i + 1}`]];
    if (!before?.length || !on?.length || !after?.length) continue;
    const ms = values => values.every(v => Number.isFinite(v.delta)) ? values.reduce((sum, v) => sum + v.delta, 0) / values.length : null;
    if ([before, on, after].some(values => ms(values) === null)) continue;
    pairs.push(ms(on) - (ms(before) + ms(after)) / 2);
  }
  return { pooled, pairedFrameTimeMs: pairs, pairedMeanMs: pairs.length ? pairs.reduce((a, b) => a + b, 0) / pairs.length : null };
}

function analyze(machines, schedulerRate = 20) {
  const client = machines.find(m => m.role === 'client');
  const player = client?.truth.filter(f => f.kind === 'player') || [];
  const inputProof = proof(player);
  const complete = machines.every(m => ['truth', 'on', 'fps'].every(k => m.complete[k]?.ended && m.complete[k].expected === m.complete[k].actual));
  const stepRows = [];
  for (const machine of machines) for (const id of new Set(machine.truth.map(f => f.id))) {
    const frames = machine.truth.filter(f => f.id === id);
    const kind = frames[0].kind;
    const within = kind === 'near' ? f => f.playerDistance >= 30 && f.playerDistance <= 150 : kind === 'far' ? f => f.playerDistance >= 2000 : () => true;
    stepRows.push({ owner: machine.role, id, kind, ...steps(frames, within), allFrames: frames.length, moving: steps(frames, f => within(f) && Math.hypot(...f.velocity) >= 0.5) });
  }
  const result = { complete, inputProof, steps: stepRows, fps: client ? fpsReport(client.fps) : null, scores: [] };
  if (!inputProof.pass || !complete) return result;
  const tagged = phases(player);
  const groups = [...new Set(player.filter(f => f.stage % 2).map(f => f.stage))].map(stage => ({ frames: tagged.filter(f => f.stage === stage), samples: client.rows.filter(r => r.id === player[0].id && r.stage === stage) }));
  for (const rate of [10, 20]) {
    result.scores.push(...scoreGroups(groups.map(g => ({ frames: g.frames, samples: decimate(g.frames, rate) })), 'infantry', rate).map(row => ({ source: 'grid', ...row })));
    if (rate <= schedulerRate) {
      const samples = groups.map(g => ({ frames: g.frames, samples: rate === schedulerRate ? g.samples : decimate(g.samples, rate) }));
      result.scores.push(...scoreGroups(samples, 'infantry', rate).map(row => ({ source: rate === schedulerRate ? 'scheduler' : 'scheduler-decimated', ...row })));
    }
  }
  result.phaseScores = {};
  for (const phase of ['sprint', 'turn', 'stanceChange']) {
    const rows = [];
    for (const rate of [10, 20]) {
      rows.push(...scoreGroups(groups.map(g => ({ frames: g.frames.filter(f => f[phase]), samples: decimate(g.frames, rate) })), 'infantry', rate).map(row => ({ source: 'grid', ...row })));
      if (rate <= schedulerRate) rows.push(...scoreGroups(groups.map(g => ({ frames: g.frames.filter(f => f[phase]), samples: rate === schedulerRate ? g.samples : decimate(g.samples, rate) })), 'infantry', rate).map(row => ({ source: rate === schedulerRate ? 'scheduler' : 'scheduler-decimated', ...row })));
    }
    result.phaseScores[phase] = rows;
  }
  return result;
}

module.exports = { read, proof, steps, phases, fpsReport, analyze };
