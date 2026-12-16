const fs = require('fs'), path = require('path');
const { readMachine, samplesFor, report } = require('./ownercapture');
const { readRunSegments } = require('./captured');
const { fpsReport } = require('./player-report');

const SAME_FRAME_P99_METRES = 0.5;
const MAX_FPS_DROP = 0.1;

function fpsDrop(off, on) {
  return Number.isFinite(off) && off > 0 && Number.isFinite(on) && on > 0 ? (off - on) / off : null;
}

function fpsWithinLimit(off, on) {
  const drop = fpsDrop(off, on);
  return drop !== null && drop <= MAX_FPS_DROP;
}

function ownerLogs(run) {
  const logs = [run.logs.server, ...run.logs.hcs];
  if (run.scenario.player) logs.push(run.logs.client);
  return logs;
}

async function waitOwnerEnd(logs, timeoutMs, now = Date.now) {
  const deadline = now() + timeoutMs;
  const pattern = /\[LCOWNER\] END \S+ \S+ \d+ truth/;
  for (const log of logs) {
    const remaining = deadline - now();
    if (remaining <= 0 || !await log.waitFor(pattern, remaining)) throw new Error(`${log.name} did not finish the capture windows`);
  }
}

async function captureAfterShutdown(run, ctx, logs) {
  await waitOwnerEnd(logs, 1500e3);
  const files = logs.map(log => log.file);
  await run.stop();
  run.check('processes exited after the shutdown drain', await run.waitForStop(300e3));
  const machines = files.map(readMachine);
  const producers = readRunSegments(run, ctx, machines[0].runId);
  const reports = machines.map(machine => {
    const samples = samplesFor(machine, producers);
    run.check(`${machine.role} ${machine.slot} capture windows ran on real capture`, !!machine.producerId && machine.restartErrors.length === 0 && machine.resumed === 'ok' && !!samples, JSON.stringify({ producer: machine.producerId, restart: machine.restartErrors, resumed: machine.resumed, segments: !!samples }));
    run.check(`${machine.role} ${machine.slot} complete truth and FPS logs`, ['fps', 'truth'].every(key => machine.complete[key]?.ended && machine.complete[key].expected === machine.complete[key].actual), JSON.stringify(machine.complete));
    return { machine, samples: samples || [], report: report(machine, samples || []) };
  });
  fs.writeFileSync(path.join(ctx.out, run.scenario.name, 'ownercapture.json'), JSON.stringify(reports.map(r => ({ ...r.report, fps: fpsReport(r.machine.fps).pooled })), null, 2));
  for (const { machine, report: r } of reports) {
    run.check(`${r.role} ${r.slot} captured rows in every on window`, r.onStages.length > 0 && r.rowsPerOnWindow.every(count => count > 0), JSON.stringify(r.rowsPerOnWindow));
    run.check(`${r.role} ${r.slot} wrote no samples after captureStop`, r.offRows === 0, String(r.offRows));
    const fps = fpsReport(machine.fps).pooled;
    run.check(`${r.role} ${r.slot} FPS in on and off windows`, fps.on.samples > 0 && fps.off.samples > 0, JSON.stringify(fps));
    const drop = fpsDrop(fps.off.mean, fps.on.mean);
    run.check(`${r.role} ${r.slot} capture-on mean FPS drop is at most 10%`, fpsWithinLimit(fps.off.mean, fps.on.mean), JSON.stringify({ off: fps.off.mean, on: fps.on.mean, drop }));
    if (machine.truth.length) run.check(`${r.role} ${r.slot} segment rows match frame truth at their stamp`, r.sameFrame.count > 0 && r.sameFrame.p99 <= SAME_FRAME_P99_METRES, JSON.stringify(r.sameFrame));
  }
  return reports;
}

module.exports = { ownerLogs, captureAfterShutdown, waitOwnerEnd, fpsDrop, fpsWithinLimit };
