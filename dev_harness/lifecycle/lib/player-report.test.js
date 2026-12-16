const test = require('node:test');
const assert = require('node:assert/strict');
const { proof, steps, phases, fpsReport, analyze, unscored } = require('./player-report');
const { playerSpawnMission } = require('./arma');

const frame = (time, x, animation = 'amovpercmstpsraswrfldnon', direction = [0, 1, 0]) => ({ time, position: [x, 0, 0], velocity: [0, 0, 0], direction, animation, stage: 1, playerDistance: 80, kind: 'player', id: 'p' });

test('places all playable mission slots on the Altis airfield', () => {
  const original = 'position[]={2990,5,2995};position[]={2992,5,2995};position[]={2994,5,2995};';
  assert.equal(playerSpawnMission(original), 'position[]={14500,0.5,16700};position[]={14502,0.5,16700};position[]={14504,0.5,16700};');
  assert.throws(() => playerSpawnMission(''), /missing player spawn/);
});

test('refuses to score a stationary player', () => {
  const complete = { truth: { ended: true, expected: 2, actual: 2 }, fps: { ended: true, expected: 0, actual: 0 } };
  const report = analyze([{ role: 'client', truth: [frame(0, 0), frame(100, 0)], rows: [], fps: [], complete }]);
  assert.equal(report.inputProof.pass, false);
  assert.deepEqual(report.scores, []);
  assert.equal(report.steps[0].zeroShare, 1);
});

test('proves disjoint sharp turns, stance changes and distance', () => {
  const frames = Array.from({ length: 24 }, (_, i) => frame(i * 300, i * 20, i === 0 ? 'AmovPercMevaSrasWrflDf' : i === 1 ? 'AmovPknlMstp' : i === 2 ? 'AmovPpneMstp' : 'standing', i % 2 ? [0, -1, 0] : [0, 1, 0]));
  const result = proof(frames);
  assert.equal(result.pass, true);
  assert.equal(result.metres, 460);
  assert.equal(result.turnsOver90InHalfSecond, 12);
  assert.equal(steps(frames).median, 20);
});

test('scores the captured player rows beside the decimated frame grid', () => {
  const truth = Array.from({ length: 24 }, (_, i) => frame(i * 300, i * 20, i === 0 ? 'AmovPercMevaSrasWrflDf' : i === 1 ? 'AmovPknlMstp' : i === 2 ? 'AmovPpneMstp' : 'standing', i % 2 ? [0, -1, 0] : [0, 1, 0]));
  const complete = Object.fromEntries(['truth', 'fps'].map(k => [k, { ended: true, expected: 0, actual: 0 }]));
  const machine = { role: 'client', truth, rows: truth, fps: [], complete };
  const scores = analyze([machine]).scores;
  assert.equal(scores.length, 12);
  assert.deepEqual(scores.filter(r => r.source === 'capture').map(r => r.method), ['hold', 'linear', 'hermite', 'extrapolate']);
  assert.equal(scores.find(r => r.source === 'capture' && r.method === 'linear').count, 0);
  assert.deepEqual(analyze([machine]).samplesPerWindow, [24]);
  assert.deepEqual(analyze([{ ...machine, rows: [] }]).samplesPerWindow, [0]);
});

test('names each player score row that scored no truth frame between two samples', () => {
  const truth = Array.from({ length: 24 }, (_, i) => frame(i * 300, i * 20, i === 0 ? 'AmovPercMevaSrasWrflDf' : i === 1 ? 'AmovPknlMstp' : i === 2 ? 'AmovPpneMstp' : 'standing', i % 2 ? [0, -1, 0] : [0, 1, 0]));
  const complete = Object.fromEntries(['truth', 'fps'].map(k => [k, { ended: true, expected: 0, actual: 0 }]));
  const sparse = truth.filter((_, i) => i % 2 === 0);
  const scores = analyze([{ role: 'client', truth, rows: sparse, fps: [], complete }]).scores;
  assert.deepEqual(unscored(scores), ['grid 10 hold', 'grid 10 linear', 'grid 10 hermite', 'grid 10 extrapolate', 'grid 20 hold', 'grid 20 linear', 'grid 20 hermite', 'grid 20 extrapolate']);
  assert.equal(scores.find(r => r.source === 'capture' && r.method === 'linear').count, 11);
  assert.equal(scores.find(r => r.source === 'capture' && r.method === 'linear').max, 0);
});

test('separates movement phases and filters near steps by actual distance', () => {
  const a = frame(0, 0, 'AmovPercMevaSrasWrflDf');
  const b = frame(100, 1, 'AmovPknlMstp', [1, 0, 0]);
  const c = { ...frame(200, 3, 'AmovPknlMstp'), playerDistance: 200 };
  const tagged = phases([a, b, c]);
  assert.equal(tagged[0].sprint, true);
  assert.equal(tagged[1].turn, true);
  assert.equal(tagged[1].stanceChange, true);
  assert.equal(steps([a, b, c], f => f.playerDistance <= 150).median, 1);
});

test('uses actual frame time and two adjacent off windows', () => {
  const report = fpsReport([['off1', 50, 40, 1, 20], ['on1', 40, 30, 2, 25], ['off2', 50, 40, 3, 20]]);
  assert.equal(report.pooled.off.mean, 50);
  assert.equal(report.pooled.on.p5, 40);
  assert.equal(report.pairedMeanMs, 5);
});
