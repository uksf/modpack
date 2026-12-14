const fs = require('fs'), path = require('path');
const { Log } = require('./logs');
const { readMachine, samplesFor, report } = require('./ownercapture');
const { readRunSegments } = require('./captured');
const { fpsReport } = require('./player-report');

const SAME_FRAME_P99_METRES = 0.5;

function ownerLogs(run) {
  const logs = [run.logs.server, ...run.logs.hcs];
  if (run.scenario.player) logs.push(new Log('client', () => run.player.rpt));
  return logs;
}

async function captureAfterShutdown(run, ctx, logs) {
  for (const log of logs) if (!await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ truth/, 1500e3)) throw new Error(`${log.name} did not finish the capture windows`);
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
    if (machine.truth.length) run.check(`${r.role} ${r.slot} segment rows match frame truth at their stamp`, r.sameFrame.count > 0 && r.sameFrame.p99 <= SAME_FRAME_P99_METRES, JSON.stringify(r.sameFrame));
  }
  return reports;
}

module.exports = { ownerLogs, captureAfterShutdown };
