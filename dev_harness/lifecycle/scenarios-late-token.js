const fs = require('fs');
const path = require('path');
const { Log } = require('./lib/logs');
const { readRunSegments } = require('./lib/captured');

module.exports = {
  'late-drain-token': {
    description: 'A producer admitted before drain receives its delayed upload token during drain',
    scenario: { player: true, headlessClients: 0, tokenProbe: true, saveProxy: 'hold-token' },
    async run(run, ctx) {
      const client = new Log('client', () => run.player.rpt);
      const held = ctx.saveProxy.heldTokenRequests();
      run.check('token issuance was held before drain', held > 0 && !client.has(/\[LCTOKEN\] stored/), `${held} refused requests; stored before drain=${client.has(/\[LCTOKEN\] stored/)}`);
      await run.stop();
      const drain = await run.logs.server.waitFor(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain /, 120e3);
      run.check('drain started before token release', !!drain && !client.has(/\[LCTOKEN\] stored/), drain ? drain[0] : 'no drain phase');
      ctx.saveProxy.releaseToken();
      const stored = await client.waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 40e3);
      run.check('admitted client stores token after drain begins', !!stored, stored ? stored[0] : 'client did not store token');
      run.check('server exits after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const lines = client.lines(/seal done producer/);
      run.check('client uploads its sealed segment', lines.some(line => /status sealed done/.test(line)), lines.join(' | ') || 'no client seal');
      const producers = stored ? readRunSegments(run, ctx, stored[1]) : [];
      const join = producers.flatMap(producer => producer.rawRows.filter(row => row.kind === 26 && String(row.fields[0]) === stored[2]));
      run.check('retry retains the original producer without duplicate join', !!stored && join.length === 1, JSON.stringify(join.map(row => row.fields)));
      fs.writeFileSync(path.join(ctx.out, 'late-token-joins.json'), JSON.stringify(join, null, 2));
    },
  },
};
