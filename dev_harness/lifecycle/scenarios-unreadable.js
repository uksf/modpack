const fs = require('fs');
const path = require('path');
const { ARMA } = require('./lib/arma');
const { Log } = require('./lib/logs');
const { readRunSegments } = require('./lib/captured');

module.exports = {
  'unreadable-client-run': {
    description: 'An unreadable client spool run is skipped once while capture opens and seals',
    scenario: { player: true, headlessClients: 0, tokenProbe: true, unreadableRun: true },
    async run(run, ctx) {
      const client = new Log('client', () => run.player.rpt);
      const stored = await client.waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 180e3);
      run.check('client capture opens with a stored token', !!stored, stored ? stored[0] : 'no stored token or open capture');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const seals = client.lines(/seal done producer/);
      run.check('client capture seals with a receipt', seals.some(line => /status sealed done/.test(line)), seals.join(' | ') || 'no client seal');
      ctx.unreadableHandle.remove();
      const producers = stored ? readRunSegments(run, ctx, stored[1]) : [];
      const producer = stored && producers.find(item => item.producerId === stored[2]);
      run.check('client produced a sealed segment', !!producer && producer.segments.length > 0, producer ? producer.segments.join(',') : 'client producer missing');
      const logDir = path.join(ARMA, 'logs');
      const logs = fs.existsSync(logDir) ? fs.readdirSync(logDir).filter(name => /^uksf_.*\.log$/i.test(name)).map(name => path.join(logDir, name)) : [];
      const matches = logs.flatMap(file => fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(line => line.includes('telemetry spool skipped') && line.includes(ctx.unreadableRun)).map(line => ({ file, line })));
      run.check('unreadable run is logged exactly once', matches.length === 1, matches.map(item => item.line).join(' | ') || `no skip log for ${ctx.unreadableRun}`);
      if (matches.length) fs.copyFileSync(matches[0].file, path.join(ctx.out, 'unreadable-client-extension.log'));
    },
  },
};
