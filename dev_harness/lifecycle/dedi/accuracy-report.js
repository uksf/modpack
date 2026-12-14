#!/usr/bin/env node
const path = require('path');
const { scoreGroups, decimate, targets } = require('../lib/accuracy');
const { records } = require('../lib/ownercapture');

async function analyze(files, rate) {
  const groups = Object.fromEntries(Object.keys(targets).map(kind => [kind, []]));
  const issues = [];
  for (const file of files) {
    const entries = new Map();
    const rows = [];
    let expected = null, ended = false, actual = 0;
    for (const { tag, words, data } of records(file)) {
      if (tag === 'BEGIN' && words[3] === 'truth') expected = +words[2];
      else if (tag === 'END' && words[3] === 'truth' && expected === +words[2]) ended = true;
      else if (tag === 'ROW' && data) rows.push(data);
      else if (tag === 'TRUTH' && data) {
        actual++;
        const [time, kind, id, position, velocity, , , stage] = data;
        if (!targets[kind] || stage % 2 !== 1) continue;
        const key = `${id}:${stage}`;
        if (!entries.has(key)) entries.set(key, { id, kind, stage, frames: [], samples: [] });
        entries.get(key).frames.push({ time, position: position.map(Number), velocity });
      }
    }
    if (!ended || actual !== expected) issues.push(`${file}: incomplete truth dump (${actual}/${expected})`);
    for (const row of rows) {
      const entry = entries.get(`${row[1]}:${row[9]}`);
      if (entry) entry.samples.push({ time: row[8], position: row[2].map(Number), velocity: row[4] });
    }
    for (const entry of entries.values()) {
      if (entry.samples.length < 2) issues.push(`${file}: ${entry.kind} stage ${entry.stage} has ${entry.samples.length} scheduler samples`);
      groups[entry.kind].push(entry);
    }
    for (const kind of Object.keys(targets)) {
      const count = [...entries.values()].filter(entry => entry.kind === kind).length;
      if (count !== 6) issues.push(`${file}: ${kind} has ${count}/6 on windows`);
    }
  }
  const rows = [];
  const motion = {};
  for (const [kind, entries] of Object.entries(groups)) {
    let sum = 0, count = 0, stopped = 0, max = 0;
    for (const entry of entries) for (const frame of entry.frames) {
      const speed = Math.hypot(...frame.velocity) * 3.6;
      sum += speed; count++; if (speed < 1) stopped++; max = Math.max(max, speed);
    }
    motion[kind] = { frames: count, meanKmh: count ? sum / count : null, maxKmh: count ? max : null, stoppedFraction: count ? stopped / count : null };
    for (const gridRate of [10, 20]) {
      rows.push(...scoreGroups(entries.map(entry => ({ frames: entry.frames, samples: decimate(entry.frames, gridRate) })), kind, gridRate).map(row => ({ source: 'grid', ...row })));
      if (gridRate === rate) rows.push(...scoreGroups(entries, kind, rate).map(row => ({ source: 'scheduler', ...row })));
    }
  }
  return { rows, motion, issues };
}

if (require.main === module) {
  const [dir, value] = process.argv.slice(2), rate = Number(value);
  if (!dir || ![10, 20].includes(rate)) { console.error('usage: node accuracy-report.js <run dir> <10|20>'); process.exit(2); }
  analyze(['server', 'hc1', 'hc2'].map(name => path.join(dir, `${name}.rpt`)), rate)
    .then(result => { console.log(JSON.stringify(result, null, 2)); if (result.issues.length) process.exitCode = 1; })
    .catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { analyze };
