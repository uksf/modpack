const fs = require('fs'), path = require('path');
const { afterShutdown } = require('./lib/checks');
const { Log } = require('./lib/logs');
const { parse } = require('./lib/ownercapture');
const { measureCpu } = require('./lib/ownercpu');

module.exports = {
  'owner-capture-smoke': {
    description: 'Owner-local capture on the server and two headless clients, compared with an idle window',
    scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture: { rateHz: 20, seconds: 60, off: true, rowMode: 'keep' } },
    async run(run, ctx) {
      const logs = [run.logs.server, ...run.logs.hcs];
      if (run.player?.rpt) logs.push(new Log('client', () => run.player.rpt));
      for (const log of logs) await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ fps/, 360e3);
      const report = parse(logs.map(log => log.file), run.scenario.ownerCapture.rateHz, run.scenario.ownerCapture.seconds);
      fs.writeFileSync(path.join(ctx.out, run.scenario.name, 'ownercapture.json'), JSON.stringify(report, null, 2));
      run.check('capture reports all mover owners', report.filter(m => ['server', 'hc'].includes(m.role)).length === 1 + run.scenario.headlessClients, JSON.stringify(report.map(m => [m.role, m.slot])));
      if (run.scenario.player) run.check('player capture report present', report.filter(m => m.role === 'client').length === 1);
      for (const machine of report) {
        const units = Object.values(machine.units);
        const expected = machine.role === 'client' ? 1 : (run.scenario.ownerCapture.infantry ?? 4) + 1;
        run.check(`${machine.role} ${machine.slot} captured ${expected} units`, units.length === expected && machine.complete.on && machine.complete.fps && !machine.complete.invalid, JSON.stringify(machine.complete));
        run.check(`${machine.role} ${machine.slot} capture quality`, units.length === expected && units.every(u => u.rate >= u.target * 0.9 && u.monotonic && u.maxGapMs !== null && u.maxGapMs <= 250), JSON.stringify(machine.units));
        run.check(`${machine.role} ${machine.slot} FPS windows`, !!machine.fps.on && !!machine.fps.off, JSON.stringify(machine.fps));
      }
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 0, player: true });
    },
  },
};

function heavy(rateHz) {
  return {
    description: `Heavy owner-local capture at ${rateHz} Hz with three FPS windows`,
    scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture: { rateHz, seconds: 120, infantry: 10, groups: 25, vehicles: 2, settle: 30 } },
    async run(run, ctx) {
      const logs = [run.logs.server, ...run.logs.hcs];
      if (run.player?.rpt) logs.push(new Log('client', () => run.player.rpt));
      const cpu = await measureCpu(run, ctx);
      run.check('CPU boundary samples present', cpu.length === 1 + run.scenario.headlessClients && cpu.every(machine => machine.boundaries.length === 4), JSON.stringify(cpu));
      for (const log of logs) await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ times/, 1200e3);
      const options = run.scenario.ownerCapture;
      const report = parse(logs.map(log => log.file), options.rateHz, options.seconds);
      fs.writeFileSync(path.join(ctx.out, run.scenario.name, 'ownercapture.json'), JSON.stringify(report, null, 2));
      run.check('capture reports all machines', report.length === 1 + run.scenario.headlessClients + Number(run.scenario.player), JSON.stringify(report.map(m => [m.role, m.slot])));
      for (const machine of report) {
        const units = Object.values(machine.units);
        const expected = machine.role === 'client' ? 1 : options.groups * options.infantry + options.vehicles * 2;
        run.check(`${machine.role} ${machine.slot} captured ${expected} units`, units.length === expected && machine.complete.on && machine.complete.fps && machine.complete.times && !machine.complete.invalid, JSON.stringify(machine.summary));
        run.check(`${machine.role} ${machine.slot} capture quality`, units.length === expected && units.every(u => u.rate >= u.target * 0.9 && u.monotonic && u.maxGapMs !== null && u.maxGapMs <= 250), JSON.stringify(machine.summary));
        const windowsComplete = options.pairs ? machine.paired?.count === options.pairs : ['off1', 'on', 'off2'].every(window => machine.fps[window]);
        run.check(`${machine.role} ${machine.slot} FPS windows and handler`, !!windowsComplete && !!machine.scheduler, JSON.stringify({ fps: machine.fps, handlerMs: machine.handlerMs }));
      }
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 0, player: run.scenario.player });
    },
  };
}

const playerCapture = require('./scenario-player');
module.exports['owner-capture-player'] = playerCapture;
module.exports['owner-capture-player-10'] = { ...playerCapture, description: 'Player input and near/far owner-local frame truth at 10 Hz', scenario: { ...playerCapture.scenario, ownerCapture: { ...playerCapture.scenario.ownerCapture, rateHz: 10 } } };
module.exports['owner-capture-heavy'] = heavy(20);
module.exports['owner-capture-heavy-10'] = heavy(10);

function accuracy(rateHz) {
  const scenario = heavy(rateHz);
  scenario.description = `Alternating owner-capture and frame-truth measurement at ${rateHz} Hz`;
  scenario.scenario.player = false;
  Object.assign(scenario.scenario.ownerCapture, { seconds: 30, pairs: 6, truth: true, budgetMs: 0.3 });
  return scenario;
}

module.exports['owner-capture-o1'] = accuracy(20);
module.exports['owner-capture-o1-10'] = accuracy(10);
const captureOnly = accuracy(20);
captureOnly.scenario.ownerCapture.truthLog = false;
module.exports['owner-capture-only'] = captureOnly;
module.exports['owner-capture-still-check'] = { ...captureOnly, scenario: { ...captureOnly.scenario, stillCheck: true } };
module.exports['owner-capture-still-combat'] = { ...captureOnly, scenario: { ...captureOnly.scenario, ownerCapture: false, stillCombat: true, stillCheck: true } };
module.exports['owner-capture-still-benchmark'] = { ...captureOnly, scenario: { ...captureOnly.scenario, ownerCapture: { ...captureOnly.scenario.ownerCapture, seconds: 60, pairs: 4 }, stillBenchmark: true, stillCheck: true } };
module.exports['owner-capture-still-noise'] = { ...captureOnly, scenario: { ...captureOnly.scenario, ownerCapture: { ...captureOnly.scenario.ownerCapture, seconds: 45, pairs: 1 }, stillNoise: true, stillCheck: true } };
for (const rowMode of ['discard', 'empty']) {
  const variant = accuracy(20);
  Object.assign(variant.scenario.ownerCapture, { truthLog: false, rowMode });
  module.exports[`owner-capture-rows-${rowMode}`] = variant;
}
const batch = accuracy(20);
Object.assign(batch.scenario.ownerCapture, { truthLog: false, spread: false });
module.exports['owner-capture-batch'] = batch;
const infantry5 = accuracy(20);
Object.assign(infantry5.scenario.ownerCapture, { truthLog: false, infantryHz: 5 });
module.exports['owner-capture-infantry5'] = infantry5;
const schedulerCheck = accuracy(20);
Object.assign(schedulerCheck.scenario.ownerCapture, { seconds: 5, pairs: 2 });
module.exports['owner-capture-scheduler-check'] = schedulerCheck;

for (const rowMode of ['keep', 'ext', 'ext100']) {
  const variant = accuracy(20);
  Object.assign(variant.scenario.ownerCapture, { truthLog: true, infantryHz: 5, rowMode });
  variant.description = 'Telemetry hand-off ' + rowMode;
  module.exports['owner-capture-telemetry-' + rowMode] = variant;
}
