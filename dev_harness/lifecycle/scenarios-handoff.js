const fs = require('fs');
const path = require('path');
const { killIdentity } = require('./lib/arma');
const { readRunSegments } = require('./lib/captured');

module.exports = {
  'capture-hc-handoff': {
    description: 'An HC disconnects and its infantry immediately fires and dies on the server',
    scenario: { player: true, headlessClients: 1, captureHandoff: true },
    async run(run, ctx) {
      const ready = await run.logs.server.waitFor(/\[LCHANDOFF\] ready (\S+) (\S+) (\S+) (\d+) (\d+)/, 180e3);
      run.check('two infantry are owned by the HC', !!ready && ready[4] === ready[5] && +ready[5] > 2, ready ? ready[0] : 'no HC ownership setup');
      if (!ready || ready[4] !== ready[5]) return;
      const hc = run.ownProcesses().find(process => /\s-client(?:\s|$)/.test(process.commandLine));
      run.check('the exact owned HC is stopped', !!hc && killIdentity(hc), hc ? `pid ${hc.pid}` : 'HC process not found');
      const events = await run.logs.server.waitFor(/\[LCHANDOFF\] events/, 180e3);
      const finished = await run.logs.server.waitFor(/\[LCHANDOFF\] finish (true|false) ([\d.]+)/, 30e3);
      run.check('server fires and kills at takeover', !!events && !!finished && finished[1] === 'false', finished ? finished[0] : 'no takeover events');
      const afterReady = run.logs.server.text().split(ready[0]).slice(1).join(ready[0]);
      const local = afterReady.match(/\[LCHANDOFF\] local (?:shooter|casualty) true/g) || [];
      const suppressed = run.logs.server.lines(/\[LCHANDOFF\] capture-local-suppressed \S+ true/);
      const serial = run.logs.server.text().match(/\[LCHANDOFF\] serial-before (-?\d+) (-?\d+)/);
      run.check('both capture Local handlers are suppressed before takeover', suppressed.length === 2, suppressed.join(' | ') || 'Local handlers were not suppressed');
      run.check('both units are untracked immediately before the events', !!serial && +serial[1] < 0 && +serial[2] < 0, serial ? serial[0] : 'no pre-event serials');
      ctx.log(`engine Local events observed: ${local.join(' | ') || 'none'}`);
      const capture = (run.logs.server.text().match(/\[LCOPEN\] active server .* run ([a-f0-9-]+)/i) || [])[1];
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const runId = capture || (run.logs.server.text().match(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain ([a-f0-9-]+)/i) || [])[1];
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      const server = producers.find(producer => producer.producerId === '1');
      const rows = server ? server.rawRows : [];
      for (const [label, id, kind] of [['shooter', ready[1], 1], ['casualty', ready[2], 4]]) {
        const relevant = rows.filter(row => [12, 14, kind].includes(row.kind) && row.fields[0] === id);
        const tail = relevant.slice(-3).map(row => row.kind);
        const eventsForId = relevant.filter(row => row.kind === kind);
        run.check(`${label} has one event after claim and identity`, eventsForId.length === 1 && JSON.stringify(tail) === JSON.stringify([12, 14, kind]), JSON.stringify(relevant.map(row => ({ kind: row.kind, fields: row.fields }))));
        const old = producers.filter(producer => producer.producerId !== '1').flatMap(producer => producer.rawRows.filter(row => row.kind === kind && row.fields[0] === id));
        run.check(`${label} event is absent from the old producer`, old.length === 0, JSON.stringify(old.map(row => row.fields)));
      }
      const shot = rows.find(row => row.kind === 1 && row.fields[0] === ready[1]);
      const hits = shot ? rows.filter(row => row.kind === 2 && row.fields[0] === shot.fields[1] && row.fields[1] === ready[3]) : [];
      run.check('shot sequence joins a hit on the target', hits.length > 0, JSON.stringify(hits.map(row => row.fields)));
      fs.writeFileSync(path.join(ctx.out, 'handoff-rows.json'), JSON.stringify(producers.map(producer => ({ producerId: producer.producerId, rows: producer.rawRows.filter(row => [1, 2, 4, 12, 14].includes(row.kind)) })), null, 2));
    },
  },
};
