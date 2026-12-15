const fs = require('fs'), path = require('path');
const { ownerLogs, fpsDrop, fpsWithinLimit } = require('./lib/owner-run');
const { readMachine } = require('./lib/ownercapture');

const modes = ['off', 'event', 'sampler', 'on'];

function summarize(machine) {
  return Object.fromEntries(modes.map(mode => {
    const rows = machine.fps.filter(([name]) => name === mode || (mode === 'off' && name === 'off1'));
    return [mode, { samples: rows.length, meanFps: rows.length ? rows.reduce((sum, row) => sum + row[1], 0) / rows.length : null, meanFrameMs: rows.length ? rows.reduce((sum, row) => sum + row[4], 0) / rows.length : null }];
  }));
}

module.exports = {
  'frame-breakdown': {
    description: 'Alternating heavy owner-local capture windows isolate events and the frame sampler',
    scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture: { seconds: 30, infantry: 10, groups: 25, vehicles: 2, settle: 30, frameModes: true } },
    async run(run, ctx) {
      const logs = ownerLogs(run);
      for (const log of logs) if (!await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ truth/, 1500e3)) throw new Error(`${log.name} did not finish the frame breakdown`);
      const machines = logs.map(log => readMachine(log.file));
      const results = machines.map(machine => ({ role: machine.role, slot: machine.slot, modes: summarize(machine) }));
      fs.writeFileSync(path.join(ctx.out, run.scenario.name, 'frame-breakdown.json'), JSON.stringify(results, null, 2));
      for (const machine of machines) {
        const values = summarize(machine);
        run.check(`${machine.role} ${machine.slot} four complete frame modes`, machine.complete.fps?.ended && machine.complete.fps.expected === machine.complete.fps.actual && modes.every(mode => values[mode].samples > 0) && machine.restartErrors.length === 0, JSON.stringify({ values, complete: machine.complete.fps, restartErrors: machine.restartErrors }));
        if (run.scenario.ownerCapture.frameProfile) {
          const lines = fs.readFileSync(machine.file, 'latin1').match(/\[LCPROFILE\] [^\r\n]+/g) || [];
          run.check(`${machine.role} ${machine.slot} sampler microbenchmarks ran`, ['fields', 'compare', 'stamp', 'own'].every(name => lines.some(line => new RegExp(` ${name} [1-9]\\d* `).test(line))), lines.join(' | ') || 'no profiling results');
        } else {
          const drop = fpsDrop(values.off.meanFps, values.on.meanFps);
          run.check(`${machine.role} ${machine.slot} capture-on mean FPS drop is at most 10%`, fpsWithinLimit(values.off.meanFps, values.on.meanFps), JSON.stringify({ off: values.off.meanFps, on: values.on.meanFps, drop }));
        }
      }
      await run.stop();
      const stopped = await run.waitForStop(300e3);
      run.check('processes exited after the shutdown drain', stopped, stopped ? 'server and HCs exited' : 'server or HC still running');
    },
  },
};

module.exports['frame-profile'] = {
  ...module.exports['frame-breakdown'],
  description: 'Measure cumulative sampler function time during alternating heavy capture modes',
  scenario: { ...module.exports['frame-breakdown'].scenario, ownerCapture: { ...module.exports['frame-breakdown'].scenario.ownerCapture, seconds: 5, frameProfile: true } },
};
