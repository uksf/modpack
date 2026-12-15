const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('./lib/captured');

module.exports = {
  'open-with-leftovers': {
    description: 'Server and both HCs open while recovering old open and segment files',
    scenario: { player: true, headlessClients: 2, openStress: true },
    async run(run, ctx) {
      const logs = [['server', run.logs.server], ...run.logs.hcs.map((log, index) => [`hc-${index}`, log])];
      const observations = [];
      for (const [name, log] of logs) {
        const match = await log.waitFor(/\[LCOPEN\] active (server|hc) max-frame-ms ([\d.]+) frames (\d+) run ([a-f0-9-]+) producer (\d+)/i, 180e3);
        observations.push({ name, match });
        run.check(`${name} capture opens without a one-second frame`, !!match && +match[2] < 1000 && +match[3] > 0, match ? match[0] : 'no frame probe or capture open');
        const errors = log.lines(/capture open failed: writer|Server capture did not open/i);
        run.check(`${name} has no writer-open failure`, errors.length === 0, errors.join(' | ') || 'no writer-open failure');
        const slot = name === 'server' ? 'dedi' : name;
        const remaining = Array.from({ length: ctx.openStress.count }, (_, index) => path.join(ctx.openStress.root, slot, ctx.openStress.launch, `leftover-${index + 1}`, '1', '000001.open')).filter(file => fs.existsSync(file));
        if (ctx.openStress.count > 0) run.check(`${name} recovered every seeded open file`, remaining.length === 0, remaining.join(' | ') || `all ${ctx.openStress.count} recovered`);
      }
      await run.stop();
      run.check('server and HCs exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const runId = observations[0].match && observations[0].match[4];
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      const server = producers.find(producer => producer.producerId === '1');
      run.check('server producer 1 has a segment', !!server && server.segments.length > 0, server ? server.segments.join(',') : 'producer 1 missing');
      fs.writeFileSync(path.join(ctx.out, 'open-frame-observations.json'), JSON.stringify(observations.map(item => ({ name: item.name, line: item.match && item.match[0] })), null, 2));
    },
  },
  'open-without-capture': {
    description: 'Trace the server and HC startup frames with capture disabled',
    scenario: { player: true, headlessClients: 2, openStress: true, openStressCount: 0, openCapture: false },
    async run(run) {
      for (const [name, log] of [['server', run.logs.server], ...run.logs.hcs.map((log, index) => [`hc-${index}`, log])]) {
        const match = await log.waitFor(/\[LCOPEN\] trace (server|hc) (\[.*\])/i, 180e3);
        const trace = match ? JSON.parse(match[2]) : [];
        const longest = trace.reduce((best, frame) => frame[1] > best[1] ? frame : best, [0, 0]);
        run.check(`${name} startup frame trace without capture`, trace.length > 0 && trace.every(frame => frame[4] === false), match ? `longest frame ${longest[1]} ms at frame ${longest[0]} time ${longest[2]} | ${match[2]}` : 'no frame trace');
      }
      await run.stop();
      run.check('server and HCs exit', await run.waitForStop(300e3), 'server or HC still running');
    },
  },
  'open-without-leftovers': {
    description: 'Measure startup frames without old telemetry segments',
    scenario: { player: true, headlessClients: 2, openStress: true, openStressCount: 0 },
    async run(run, ctx) { return module.exports['open-with-leftovers'].run(run, ctx); },
  },
};
