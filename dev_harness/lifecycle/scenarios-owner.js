const { measureCpu } = require('./lib/ownercpu');
const { ownerLogs, captureAfterShutdown } = require('./lib/owner-run');

function owned(options, role) {
  return role === 'client' ? 1 : options.groups * options.infantry + options.vehicles * 2;
}

function benchmark(description, ownerCapture, extra = {}) {
  return {
    description,
    scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture, ...extra },
    async run(run, ctx) {
      const logs = ownerLogs(run);
      if (!run.scenario.ownerCapture.pairs) {
        const cpu = await measureCpu(run, ctx);
        run.check('CPU boundary samples present', cpu.length === 1 + run.scenario.headlessClients && cpu.every(machine => machine.boundaries.length === 4), JSON.stringify(cpu));
      }
      const reports = await captureAfterShutdown(run, ctx, logs);
      run.check('capture reports all machines', reports.length === logs.length && reports.every(r => r.machine.producerId), JSON.stringify(reports.map(r => [r.machine.role, r.machine.slot, r.machine.producerId])));
      for (const { report: r } of reports) {
        const expected = owned(run.scenario.ownerCapture, r.role);
        run.check(`${r.role} ${r.slot} captured at least ${expected} units`, r.units >= expected, String(r.units));
        run.check(`${r.role} ${r.slot} sampled every object it owned at capture start, mounted crew included`, r.missing.length === 0, JSON.stringify(r.missing));
        run.note(`${r.role} ${r.slot} sampled but not owned at capture start`, JSON.stringify(r.unlisted));
        for (const score of r.scores) run.note(`${r.role} ${r.slot} ${score.kind} ${score.id} linear`, JSON.stringify(score.linear));
        if (run.scenario.ownerCapture.pairs && r.role !== 'client') run.check(`${r.role} ${r.slot} every truth unit meets capture accuracy targets`, r.scores.length > 0 && r.scores.every(score => score.linear.count > 0 && score.linear.pass), JSON.stringify(r.scores.map(score => ({ kind: score.kind, id: score.id, ...score.linear }))));
      }
    },
  };
}

module.exports = {
  'owner-capture-smoke': benchmark('Owner-local capture on the server, two headless clients and a player, stopped and restarted with captureStop and captureStart and compared with frame truth', { seconds: 30, infantry: 4, groups: 1, vehicles: 1, truth: true }),
  'owner-capture-heavy': benchmark('Heavy owner-local capture with three FPS windows', { seconds: 120, infantry: 10, groups: 25, vehicles: 2, settle: 30 }),
  'owner-accuracy': benchmark('Alternating owner-capture and frame-truth windows scored per class', { seconds: 30, infantry: 10, groups: 25, vehicles: 2, settle: 30, pairs: 6, truth: true }),
  'owner-capture-player': require('./scenario-player'),
};
