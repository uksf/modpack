#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const { parse } = require('../lib/ownercapture');

const [dir, rate] = process.argv.slice(2);
if (!dir || !rate) { console.error('usage: node ownercap-report.js <run dir> <rate Hz>'); process.exit(2); }
const files = ['server', 'hc1', 'hc2'].map(name => path.join(dir, `${name}.rpt`));
const report = parse(files, +rate, 120);
const [, ...rows] = fs.readFileSync(path.join(dir, 'cpu.tsv'), 'utf8').trim().split('\n').map(line => line.split(' '));
const cpu = {};
for (const [label, pid, boundary, wall, ut, st, tck, tick] of rows) {
  (cpu[label] ||= { pid: +pid, boundaries: [] }).boundaries[+boundary] = { wall: +wall, tick: +tick, seconds: (+ut + +st) / +tck };
}
for (const label of Object.keys(cpu)) {
  const b = cpu[label].boundaries;
  cpu[label].windows = Object.fromEntries(['off1', 'on', 'off2'].map((w, i) => [w, { cpuSeconds: +(b[i + 1].seconds - b[i].seconds).toFixed(2), wallSeconds: +(b[i + 1].wall - b[i].wall).toFixed(2) }]));
}
const machines = report.map((m, i) => ({ label: ['server', 'hc1', 'hc2'][i], role: m.role, slot: m.slot, summary: m.summary, measuredSeconds: m.measuredSeconds, fps: m.fps, pooled: m.pooled, paired: m.paired, handlerMs: m.handlerMs, scheduler: m.scheduler, complete: m.complete, cpu: cpu[['server', 'hc1', 'hc2'][i]] }));
fs.writeFileSync(path.join(dir, 'ownercapture.json'), JSON.stringify({ machines, units: report.map(m => m.units) }, null, 2));
const f = (n, d = 1) => n === undefined || n === null ? '-' : n.toFixed(d);
const fps = w => w ? `${f(w.mean)}/${f(w.p5)}/${f(w.min)}` : '-';
if (machines.some(m => m.paired)) {
  console.log('| machine | units | rate Hz | max gap ms | FPS off mean/p5/min | FPS on mean/p5/min | paired on-off mean/min/max | scheduler ms mean/p99/max | units/frame | late | skipped |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const m of machines) console.log(`| ${m.label} | ${m.summary.unitCount} | ${f(m.summary.rate, 2)} | ${m.summary.maxGapMs} | ${fps(m.pooled.off)} | ${fps(m.pooled.on)} | ${m.paired ? `${f(m.paired.mean)}/${f(m.paired.min)}/${f(m.paired.max)}` : '-'} | ${m.handlerMs ? `${f(m.handlerMs.mean, 3)}/${f(m.handlerMs.p99, 3)}/${f(m.handlerMs.max, 3)}` : '-'} | ${f(m.scheduler?.unitsPerFrame, 2)} | ${m.scheduler?.late ?? '-'} | ${m.scheduler?.skipped ?? '-'} |`);
  process.exit(0);
}
console.log('| machine | entities | rows | rate Hz | max gap ms | monotonic | FPS off-1 mean/p5/min | FPS on | FPS off-2 | handler ms mean/p99/max | CPU s off-1/on/off-2 |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const m of machines) {
  const c = m.cpu?.windows;
  console.log(`| ${m.label} (${m.role} ${m.slot}) | ${m.summary.unitCount} | ${m.summary.rows} | ${f(m.summary.rate, 2)} | ${m.summary.maxGapMs} | ${m.summary.monotonic} | ${fps(m.fps.off1)} | ${fps(m.fps.on)} | ${fps(m.fps.off2)} | ${m.handlerMs ? `${f(m.handlerMs.mean, 2)}/${f(m.handlerMs.p99, 2)}/${f(m.handlerMs.max, 2)}` : '-'} | ${c ? `${c.off1.cpuSeconds}/${c.on.cpuSeconds}/${c.off2.cpuSeconds}` : '-'} |`);
}
