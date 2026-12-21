const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');

const near = (row, x) => Array.isArray(row.pos) && Math.abs(Number(row.pos[0]) - x) < 1;

module.exports = {
  'capture-objects': {
    description: 'Crates and physics objects are sampled while the objects area is on, and a player client records a door opening and closing',
    scenario: { world: 'Altis', headlessClients: 0, player: true, captureObjects: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCOBJECTS\] done/, 300e3);
      run.check('objects setup completed', !!done, done ? done[0] : 'no completion line');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server still running after drain');
      const text = run.logs.server.text();
      const runId = (text.match(/\[LCOBJECTS\] run ([a-f0-9-]+)/i) || [])[1];
      const ids = text.match(/\[LCOBJECTS\] ids crate=(\S+) thing=(\S+) thingClass=(\S+) listed=(\S+)/);
      const door = text.match(/\[LCOBJECTS\] door (\d+) (\S+) ([^\s"]+)/);
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      const server = producers.find(producer => producer.producerId === '1')?.rawRows ?? [];
      const crate = ids ? ids[1] : '';
      const thing = ids ? ids[2] : '';
      run.note('crate listed in vehicles', ids ? ids[4] : 'missing');
      const of = (kind, id) => server.filter(row => row.kind === kind && (row.fields[0] === id || row.id === id));
      run.check('crate and physics object identity', of(14, crate).length >= 1 && of(14, thing).length >= 1, JSON.stringify({ crate: of(14, crate).map(r => r.fields), thing: of(14, thing).map(r => r.fields) }));
      const switches = server.filter(row => row.kind === 42 && row.fields[0] === 'objects');
      const off = server.indexOf(switches.find(row => row.fields[1] === '0'));
      const on = server.indexOf(switches.find(row => row.fields[1] === '1'));
      const crateSamples = server.map((row, index) => ({ row, index })).filter(({ row }) => row.kind === 0 && row.id === crate);
      const before = crateSamples.filter(({ index }) => off < 0 || index < off);
      const during = crateSamples.filter(({ index }) => index > off && index < on);
      const after = crateSamples.filter(({ index }) => on >= 0 && index > on);
      run.check('crate position sampled after a move', before.some(({ row }) => near(row, 14610)), JSON.stringify(before.map(({ row }) => row.pos)));
      run.check('objects off then on', off >= 0 && on > off, JSON.stringify(switches.map(row => row.fields)));
      run.check('no crate samples while objects are off', off >= 0 && on > off && during.length === 0, JSON.stringify(during.map(({ row }) => row.pos)));
      run.check('crate sampled again after objects come back on', after.some(({ row }) => near(row, 14630)), JSON.stringify(after.map(({ row }) => row.pos)));
      const rejoin = server.slice(on + 1).filter(row => (row.id ?? row.fields[0]) === crate && [0, 12, 14].includes(row.kind)).slice(0, 3).map(row => row.kind);
      run.check('crate claim and identity come before its first sample after objects come back on', on >= 0 && rejoin.join() === '12,14,0', JSON.stringify(rejoin));
      const thingDuring = server.filter((row, index) => row.kind === 0 && row.id === thing && index > off && index < on);
      run.check('no physics object samples while objects are off', off >= 0 && thingDuring.length === 0, JSON.stringify(thingDuring.map(row => row.pos)));
      run.check('crate destruction is a death row', of(4, crate).length === 1, JSON.stringify(of(4, crate).map(r => r.fields)));
      const client = producers.filter(producer => producer.producerId !== '1').flatMap(producer => producer.rawRows);
      const doorRows = door ? client.filter(row => row.kind === 43 && row.fields[0] === door[2] && row.fields[2] === 'door_1') : [];
      run.check('door opens then closes in kind 43', !!door && door[2] !== 'none' && doorRows.map(row => row.fields[3]).join(',') === '1,0' && doorRows[0].fields[1] === door[3] && doorRows[0].fields.length === 7, JSON.stringify({ door: door && door.slice(1), rows: doorRows.map(row => row.fields), all43: client.filter(row => row.kind === 43).length }));
      const teams = client.filter(row => row.kind === 14 && row.fields.length === 10).map(row => row.fields.slice(8));
      run.check('the player identity carries its leader flag and team colour', teams.some(([leader, team]) => leader === '1' && team === 'RED'), JSON.stringify(teams));
      fs.writeFileSync(path.join(ctx.out, 'capture-objects-rows.json'), JSON.stringify(producers.map(producer => ({ producerId: producer.producerId, rows: producer.rawRows.filter(row => [0, 4, 12, 13, 14, 25, 42, 43].includes(row.kind) && (row.kind === 43 || row.kind === 42 || [crate, thing].includes(row.id ?? row.fields[0]))) })), null, 2));
    },
  },
};
