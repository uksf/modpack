const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');

module.exports = {
  'capture-instant-death': {
    description: 'A newly created HC man and server vehicle die in their creation frame',
    scenario: { headlessClients: 1, player: true, captureLanes: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCLANE\] done/, 240e3);
      run.check('instant-death setup completed', !!done, done ? done[0] : 'no completion line');
      await run.stop();
      run.check('server and HC exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const text = run.logs.server.text();
      const runId = (text.match(/\[LCLANE\] run ([a-f0-9-]+)/i) || [])[1];
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      for (const role of ['server', 'hc']) {
        const match = text.match(new RegExp(`\\[LCLANE\\] instant ${role} (\\S+) (\\S+) (true|false) (\\S+)`));
        run.check(`${role} instant-death setup is local`, !!match && match[3] === 'true' && match[1] !== '0:0', match ? match[0] : 'missing setup line');
        const [id, type, side] = match ? [match[1], match[2], match[4]] : ['', '', ''];
        const owned = producers.filter(producer => producer.rawRows.some(row => row.kind === 4 && row.fields[0] === id));
        const rows = owned.flatMap(producer => producer.rawRows);
        const identity = rows.filter(row => row.kind === 14 && row.fields[0] === id);
        const classes = rows.filter(row => row.kind === 25 && row.fields[0] === type);
        const deaths = rows.filter(row => row.kind === 4 && row.fields[0] === id);
        const ordered = identity.length === 1 && classes.length === 1 && deaths.length === 1 && rows.indexOf(identity[0]) < rows.indexOf(deaths[0]) && rows.indexOf(classes[0]) < rows.indexOf(deaths[0]);
        run.check(`${role} death has exactly one preceding identity and class row`, owned.length === 1 && ordered && identity[0].fields[1] === type && identity[0].fields[2] === side, JSON.stringify({ id, type, side, producers: owned.map(p => p.producerId), identity: identity.map(r => r.fields), classes: classes.map(r => r.fields), deaths: deaths.map(r => r.fields) }));
      }
      fs.writeFileSync(path.join(ctx.out, 'instant-death-rows.json'), JSON.stringify(producers.map(producer => ({ producerId: producer.producerId, rows: producer.rawRows.filter(row => [4, 14, 25].includes(row.kind)) })), null, 2));
    },
  },
};
