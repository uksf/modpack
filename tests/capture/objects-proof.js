const { failClosed } = require('./evidence');

const near = (row, x) => Array.isArray(row.pos) && Math.abs(Number(row.pos[0]) - x) < 1;

function captureObjects(text, producers) {
  const runId = (text.match(/\[LCOBJECTS\] run ([a-f0-9-]+)/i) || [])[1];
  const ids = text.match(/\[LCOBJECTS\] ids crate=(\S+) thing=(\S+) thingClass=(\S+) listed=(\S+)/);
  const door = text.match(/\[LCOBJECTS\] door (\d+) (\S+) ([^\s"]+)/);
  const server = (producers.find(producer => producer.producerId === '1') || { rawRows: [] }).rawRows;
  const crate = ids ? ids[1] : '';
  const thing = ids ? ids[2] : '';
  const of = (kind, id) => server.filter(row => row.kind === kind && (row.fields[0] === id || row.id === id));
  const switches = server.filter(row => row.kind === 42 && row.fields[0] === 'objects');
  const off = server.indexOf(switches.find(row => row.fields[1] === '0'));
  const on = server.indexOf(switches.find(row => row.fields[1] === '1'));
  const crateSamples = server.map((row, index) => ({ row, index })).filter(({ row }) => row.kind === 0 && row.id === crate);
  const before = crateSamples.filter(({ index }) => off < 0 || index < off);
  const during = crateSamples.filter(({ index }) => index > off && index < on);
  const after = crateSamples.filter(({ index }) => on >= 0 && index > on);
  const rejoin = server.slice(on + 1).filter(row => (row.id ?? row.fields[0]) === crate && [0, 12, 14].includes(row.kind)).slice(0, 3).map(row => row.kind);
  const thingDuring = server.filter((row, index) => row.kind === 0 && row.id === thing && index > off && index < on);
  const client = producers.filter(producer => producer.producerId !== '1').flatMap(producer => producer.rawRows);
  const doorRows = door ? client.filter(row => row.kind === 43 && row.fields[0] === door[2] && row.fields[2] === 'door_1') : [];
  const teams = client.filter(row => row.kind === 14 && row.fields.length === 10).map(row => row.fields.slice(8));
  return [
    failClosed('objects setup completed', /\[LCOBJECTS\] done/.test(text), 'no completion line'),
    failClosed('capture run id logged', !!runId, 'no run line'),
    failClosed('crate and physics object identity', of(14, crate).length >= 1 && of(14, thing).length >= 1, JSON.stringify({ crate: of(14, crate).map(row => row.fields), thing: of(14, thing).map(row => row.fields) })),
    failClosed('crate position sampled after a move', before.some(({ row }) => near(row, 14610)), JSON.stringify(before.map(({ row }) => row.pos))),
    failClosed('objects off then on', off >= 0 && on > off, JSON.stringify(switches.map(row => row.fields))),
    failClosed('no crate samples while objects are off', off >= 0 && on > off && during.length === 0, JSON.stringify(during.map(({ row }) => row.pos))),
    failClosed('crate sampled again after objects come back on', after.some(({ row }) => near(row, 14630)), JSON.stringify(after.map(({ row }) => row.pos))),
    failClosed('crate claim and identity come before its first sample after objects come back on', on >= 0 && rejoin.join() === '12,14,0', JSON.stringify(rejoin)),
    failClosed('no physics object samples while objects are off', off >= 0 && thingDuring.length === 0, JSON.stringify(thingDuring.map(row => row.pos))),
    failClosed('crate destruction is a death row', of(4, crate).length === 1, JSON.stringify(of(4, crate).map(row => row.fields))),
    failClosed('door opens then closes in kind 43', !!door && door[2] !== 'none' && doorRows.map(row => row.fields[3]).join(',') === '1,0' && doorRows[0].fields[1] === door[3] && doorRows[0].fields.length === 7, JSON.stringify({ door: door && door.slice(1), rows: doorRows.map(row => row.fields), all43: client.filter(row => row.kind === 43).length })),
    failClosed('the player identity carries its leader flag and team colour', teams.some(([leader, team]) => leader === '1' && team === 'RED'), JSON.stringify(teams)),
  ];
}

module.exports = { captureObjects };
