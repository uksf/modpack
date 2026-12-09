const fs = require('fs'), path = require('path');
const { afterShutdown } = require('./lib/checks');
const { parse } = require('./lib/ownercapture');

module.exports = {
  'owner-capture-smoke': {
    description: 'Owner-local capture on the server and two headless clients, compared with an idle window',
    scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture: { rateHz: 20, seconds: 60, off: true } },
    async run(run, ctx) {
      const logs = [run.logs.server, ...run.logs.hcs];
      if (run.player?.rpt) logs.push({ file: run.player.rpt, text() {} });
      for (const log of logs) {
        if (log.waitFor) await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ fps/, 240e3);
        else log.text();
      }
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
