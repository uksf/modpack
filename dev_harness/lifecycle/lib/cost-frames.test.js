const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const MISSION = path.join(__dirname, '..', 'mission');
const SETUP_MS = 333;
const STOP_DRAIN_MS = 777;
const RESTART_MS = 555;
const FRAME_MS = 10;

function toJs(sqf) {
  return sqf
    .replace(/!isNil "(\w+)"/g, '(g.$1 !== undefined)')
    .replace(/private (_\w+) =/g, 'let $1 =')
    .replace(/\b(?<!g\.)(lc_\w+|diag_tickTime|diag_deltaTime)\b/g, 'g.$1')
    .replace(/\) then \{/g, ') {')
    .replace(/\};/g, '}');
}

function frameCounter() {
  const owner = fs.readFileSync(path.join(MISSION, 'ownercapture.sqf'), 'utf8').replaceAll('\r\n', '\n');
  const cost = fs.readFileSync(path.join(MISSION, 'costcompare.sqf'), 'utf8').replaceAll('\r\n', '\n');
  const open = 'lc_ownerHandler = addMissionEventHandler ["EachFrame", {\n';
  const start = owner.indexOf(open) + open.length;
  const end = owner.slice(start).search(/\n {4}if \((_turn|_now - lc_ownerWindowStart >= lc_ownerDuration)\) then \{/);
  assert.ok(start > open.length && end > 0, 'EachFrame handler frame accounting not found');
  const init = cost.match(/^lc_costFrame\w* = .*;$/gm) || [];
  const g = {};
  new Function('g', toJs(init.join('\n')))(g);
  return { g, frame: new Function('g', toJs(owner.slice(start, start + end))) };
}

function windowTotals(stages, framesPerWindow) {
  const { g, frame } = frameCounter();
  g.lc_ownerDuration = 1;
  g.lc_ownerWindowStart = 0;
  let previousMs = SETUP_MS;
  let opened = { ms: g.lc_costFrameMs, n: g.lc_costFrameN };
  const totals = [];
  for (let stage = 0; stage < stages; stage++) {
    for (let index = 0; index < framesPerWindow; index++) {
      const turn = index === framesPerWindow - 1;
      g.diag_deltaTime = previousMs / 1000;
      g.diag_tickTime = g.lc_ownerWindowStart + (turn ? 1 : 0.5);
      frame(g);
      if (turn) {
        g.lc_ownerWindowStart = g.diag_tickTime;
        totals.push({ ms: Math.round(g.lc_costFrameMs - opened.ms), n: g.lc_costFrameN - opened.n });
        opened = { ms: g.lc_costFrameMs, n: g.lc_costFrameN };
        previousMs = (stage + 1) % 2 === 1 ? RESTART_MS : STOP_DRAIN_MS;
      } else {
        previousMs = FRAME_MS;
      }
    }
  }
  return totals;
}

test('stop drain and restart frames stay out of every off and on whole-frame total', () => {
  assert.deepEqual(windowTotals(4, 6), [
    { ms: 30, n: 3 },
    { ms: 40, n: 4 },
    { ms: 40, n: 4 },
    { ms: 40, n: 4 },
  ]);
});

test('a window of only transition frames carries no whole-frame total', () => {
  assert.deepEqual(windowTotals(3, 2), [
    { ms: 0, n: 0 },
    { ms: 0, n: 0 },
    { ms: 0, n: 0 },
  ]);
});
