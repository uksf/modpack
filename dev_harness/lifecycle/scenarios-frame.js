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
        const drop = fpsDrop(values.off.meanFps, values.on.meanFps);
        run.check(`${machine.role} ${machine.slot} capture-on mean FPS drop is at most 10%`, fpsWithinLimit(values.off.meanFps, values.on.meanFps), JSON.stringify({ off: values.off.meanFps, on: values.on.meanFps, drop }));
      }
      await run.stop();
      const stopped = await run.waitForStop(300e3);
      run.check('processes exited after the shutdown drain', stopped, stopped ? 'server and HCs exited' : 'server or HC still running');
    },
  },
};

function profileParts(file) {
  const parts = {};
  for (const [, part, totalMs, calls] of fs.readFileSync(file, 'latin1').matchAll(/\[LCPROFILE\] \S+ \S+ (\w+) ([\d.e+-]+) (\d+)/g)) parts[part] = { totalMs: +totalMs, calls: +calls };
  const frames = parts.frame?.calls || 0;
  for (const value of Object.values(parts)) {
    value.msPerFrame = frames ? value.totalMs / frames : null;
    value.usPerCall = value.calls ? value.totalMs * 1000 / value.calls : null;
  }
  if (parts.ring && parts.entry) parts.bookkeeping = { totalMs: parts.ring.totalMs - parts.entry.totalMs, msPerFrame: (parts.ring.totalMs - parts.entry.totalMs) / frames };
  return { frames, parts };
}

module.exports['frame-profile'] = {
  description: 'Time each part of the real capture frame path in alternating heavy capture windows',
  scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture: { seconds: 30, infantry: 10, groups: 25, vehicles: 2, settle: 30, pairs: 3, frameProfile: true } },
  async run(run, ctx) {
    const logs = ownerLogs(run);
    for (const log of logs) if (!await log.waitFor(/\[LCPROFILE\] \S+ \S+ end \d+/, 1500e3)) throw new Error(`${log.name} did not report the capture profile`);
    const results = logs.map(log => ({ name: log.name, ...profileParts(log.file) }));
    fs.writeFileSync(path.join(ctx.out, run.scenario.name, 'frame-profile.json'), JSON.stringify(results, null, 2));
    for (const result of results) run.check(`${result.name} profiled capture frames and sampler visits`, result.frames > 0 && result.parts.entry?.calls > 0, JSON.stringify(Object.fromEntries(Object.entries(result.parts).map(([part, value]) => [part, value.msPerFrame === null ? null : +value.msPerFrame.toFixed(3)]))));
    await run.stop();
    const stopped = await run.waitForStop(300e3);
    run.check('processes exited after the shutdown drain', stopped, stopped ? 'server and HCs exited' : 'server or HC still running');
  },
};
