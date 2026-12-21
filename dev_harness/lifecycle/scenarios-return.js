const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');
const { sleep } = require('./lib/sleep');

function rowsFor(producers, netId) {
  return producers.flatMap(producer => producer.rawRows.filter(row => row.fields[0] === netId).map(row => ({ producerId: producer.producerId, kind: row.kind, t: row.t, fields: row.fields })));
}

module.exports = {
  'capture-ownership-return': {
    description: 'A server unit joins an HC group and returns to its first group, and the server rewrites its identity on the return claim',
    scenario: { player: true, headlessClients: 1, captureReturn: true },
    async run(run, ctx) {
      const moved = await run.logs.server.waitFor(/\[LCRETURN\] moved (\d+) (\d+) (\S+)/, 240e3);
      run.check('the unit moves to the HC with its new group', !!moved && moved[1] === moved[2] && moved[3] === 'LCReturnBravo', moved ? moved[0] : 'no move to the HC');
      const done = await run.logs.server.waitFor(/\[LCRETURN\] done (\S+) (true|false) (\S+) (\S+) ([a-f0-9-]+)/i, 120e3);
      run.check('the unit returns to the server', !!done && done[2] === 'true', done ? done[0] : 'no return');
      await run.stop();
      run.check('server and HC exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      if (!done) return;
      const rows = rowsFor(readRunSegments(run, ctx, done[5]), done[1]);
      const hcIdentity = rows.filter(row => row.producerId !== '1' && row.kind === 14).map(row => row.fields[3]);
      run.check('the HC records the second group', hcIdentity.includes(done[4]), JSON.stringify(hcIdentity));
      const server = rows.filter(row => row.producerId === '1');
      const lastClaim = server.map(row => row.kind).lastIndexOf(12);
      const afterClaim = lastClaim < 0 ? [] : server.slice(lastClaim + 1).filter(row => row.kind === 14).map(row => row.fields[3]);
      run.check('the server return claim is followed by an identity row for the first group', afterClaim[0] === done[3], JSON.stringify(server.map(row => [row.kind, row.fields[3]])));
      fs.writeFileSync(path.join(ctx.out, 'return-rows.json'), JSON.stringify(rows.filter(row => [12, 13, 14].includes(row.kind)), null, 2));
    },
  },
  'capture-scripted-end': {
    description: 'A mission script ends the mission in the same step as a death, and the server segment keeps the death and the mission end',
    scenario: { captureScriptedEnd: true },
    async run(run, ctx) {
      const ending = await run.logs.server.waitFor(/\[LCEND\] ending (\S+) ([a-f0-9-]+)/i, 240e3);
      run.check('the mission script ends the mission', !!ending, ending ? ending[0] : 'no scripted end');
      const ended = await run.logs.server.waitFor(/\[LC\] MPEnded server /, 120e3);
      run.check('mission ended', !!ended, ended ? ended[0] : 'no MPEnded line');
      if (!ending) return;
      await sleep(15e3);
      const producers = readRunSegments(run, ctx, ending[2]);
      const server = producers.find(producer => producer.producerId === '1');
      const rows = server ? server.rawRows : [];
      const death = rows.findIndex(row => row.kind === 4 && row.fields[0] === ending[1]);
      const end = rows.findIndex(row => row.kind === 20);
      run.check('the sealed server segment holds the death and then the mission end', death >= 0 && end > death, JSON.stringify(rows.slice(-5).map(row => ({ kind: row.kind, fields: row.fields }))));
      run.check('the mission end is the last row', end >= 0 && end === rows.length - 1, `end ${end} of ${rows.length}`);
    },
  },
};
