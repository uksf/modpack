const fs = require('fs');
const path = require('path');
const { Log } = require('./lib/logs');
const { readRunSegments } = require('./lib/captured');

module.exports = {
  'quick-rejoin': {
    description: 'The same player reconnects after a crash and receives a new producer',
    scenario: { player: true, headlessClients: 1, tokenProbe: true },
    async run(run, ctx) {
      const client = new Log('client', () => run.player.rpt);
      const first = await client.waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 90e3);
      run.check('original producer stores its token', !!first, first ? first[0] : 'original token not stored');
      await run.player.relaunch();
      const admissions = await run.logs.server.waitForCount(/\[UKSF\] \(persistence\) (?:INFO|WARNING|ERROR): play admitted /, 2, 180e3);
      const rejoinedClient = new Log('rejoined-client', () => run.player.rpt);
      const second = await rejoinedClient.waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 120e3);
      run.check('rejoined connection stores a new producer token', !!first && !!second && first[1] === second[1] && first[2] !== second[2], `first ${first ? first[0] : 'missing'} second ${second ? second[0] : 'missing'}`);
      const lines = run.logs.server.lines(/\[UKSF\] \(persistence\) (?:INFO|WARNING|ERROR): play admitted /);
      run.check('same UID is admitted twice with different connection identities', !!admissions && lines.filter(line => line.includes(run.playerUid)).length >= 2 && new Set(lines.filter(line => line.includes(run.playerUid)).map(line => line.slice(line.indexOf(run.playerUid) + run.playerUid.length))).size >= 2, lines.join(' | ') || 'missing admissions');
      await run.stop();
      run.check('server and HC exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const producers = first ? readRunSegments(run, ctx, first[1]) : [];
      const joins = producers.flatMap(producer => producer.rawRows.filter(row => row.kind === 26 && row.fields[2] === run.playerUid));
      run.check('exactly two join rows identify both producers', !!first && !!second && joins.length === 2 && new Set(joins.map(row => row.fields[0])).size === 2 && joins.some(row => row.fields[0] === first[2]) && joins.some(row => row.fields[0] === second[2]), JSON.stringify(joins.map(row => row.fields)));
      const old = first && producers.find(producer => producer.producerId === first[2]);
      run.check('old producer has a sealed segment', !!old && old.segments.length > 0, old ? old.segments.join(',') : 'old producer missing');
      fs.writeFileSync(path.join(ctx.out, 'rejoin-rows.json'), JSON.stringify({ joins, producers: producers.map(producer => ({ producerId: producer.producerId, segments: producer.segments })) }, null, 2));
    },
  },
};
