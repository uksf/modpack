const { eventsFrom, failClosed, exact } = require('./evidence');

function instantDeath(text, producers) {
  const pairs = [];
  pairs.push(failClosed('instant-death setup completed', /\[LCLANE\] done/.test(text), 'no completion line'));
  for (const role of ['server', 'hc']) {
    const match = text.match(new RegExp(`\\[LCLANE\\] instant ${role} (\\S+) (\\S+) (true|false) (\\S+)`));
    pairs.push(failClosed(`${role} instant-death setup is local`, !!match && match[3] === 'true' && match[1] !== '0:0', match ? match[0] : 'missing setup line'));
    const [id, type, side] = match ? [match[1], match[2], match[4]] : ['', '', ''];
    const owned = producers.filter(producer => producer.rawRows.some(row => row.kind === 4 && row.fields[0] === id));
    const rows = owned.flatMap(producer => producer.rawRows);
    const identity = rows.filter(row => row.kind === 14 && row.fields[0] === id);
    const classes = rows.filter(row => row.kind === 25 && row.fields[0] === type);
    const deaths = rows.filter(row => row.kind === 4 && row.fields[0] === id);
    const ordered = identity.length === 1 && classes.length === 1 && deaths.length === 1
      && rows.indexOf(identity[0]) < rows.indexOf(deaths[0]) && rows.indexOf(classes[0]) < rows.indexOf(deaths[0]);
    const ok = owned.length === 1 && ordered && identity[0] && identity[0].fields[1] === type && identity[0].fields[2] === side;
    pairs.push(failClosed(
      `${role} death has exactly one preceding identity and class row`,
      ok,
      JSON.stringify({ id, type, side, producers: owned.map(producer => producer.producerId), identity: identity.map(row => row.fields), classes: classes.map(row => row.fields), deaths: deaths.map(row => row.fields) }),
    ));
  }
  return pairs;
}

function rapidSeat(text, producers) {
  const done = text.match(/\[LCSEAT\] done (\S+) (\S+) ([\d.]+) (\S+) ([a-f0-9-]+)/i);
  const swap = text.match(/\[LCSEAT\] swap (\S+) (\S+) (\d+) (\d+) (true|false)/);
  const pairs = [
    failClosed('seat round trip completes within one second', !!done && +done[3] < 1, done ? done[0] : 'no seat round trip'),
    failClosed('occupants on different owners complete the swap', !!swap && swap[3] !== swap[4] && swap[5] === 'true', swap ? swap[0] : 'no cross-owner swap'),
    failClosed('seat rows are queued before stop', /\[LCSEAT\] queued/.test(text), 'no queued line'),
  ];
  const server = done ? producers.find(producer => producer.producerId === '1') : null;
  const rows = server ? server.rawRows : [];
  const seats = done ? rows.filter(row => row.kind === 9 && row.fields[0] === done[1] && row.fields[1] === done[2]) : [];
  const shots = done ? rows.filter(row => row.kind === 1 && row.fields[0] === done[1]) : [];
  const gunner = seats.findIndex(row => row.fields[2] === 'turret');
  const cargo = gunner < 0 ? -1 : seats.findIndex((row, index) => index > gunner && row.fields[2] === 'cargo');
  const inSeat = gunner >= 0 && cargo > gunner && shots.length === 1 && rows.indexOf(seats[gunner]) < rows.indexOf(shots[0]) && rows.indexOf(shots[0]) < rows.indexOf(seats[cargo]) && seats[gunner].t <= shots[0].t && shots[0].t <= seats[cargo].t;
  pairs.push(failClosed('gunner and cargo seat rows bracket the shot', inSeat, JSON.stringify({ seats: seats.map(row => ({ t: row.t, fields: row.fields })), shots: shots.map(row => ({ t: row.t, fields: row.fields })) })));
  const partner = swap && done ? producers.flatMap(producer => producer.rawRows.filter(row => row.kind === 9 && row.fields[0] === swap[2] && row.fields[1] === done[2]).map(row => ({ producerId: producer.producerId, row }))) : [];
  const riderRoles = seats.map(row => row.fields[2]);
  const partnerRoles = partner.map(item => item.row.fields[2]);
  const swapOk = JSON.stringify(riderRoles) === JSON.stringify(['cargo', 'turret', 'cargo', 'turret', 'cargo'])
    && JSON.stringify(partnerRoles) === JSON.stringify(['cargo', 'turret'])
    && partner.every(item => item.producerId !== '1');
  pairs.push(failClosed('cross-owner swap records one seat change per occupant without poll duplicates', swapOk, JSON.stringify({ riderRoles, partner: partner.map(item => ({ producerId: item.producerId, fields: item.row.fields })) })));
  return pairs;
}

function ownershipReturn(text, producers) {
  const moved = text.match(/\[LCRETURN\] moved (\d+) (\d+) (\S+)/);
  const done = text.match(/\[LCRETURN\] done (\S+) (true|false) (\S+) (\S+) ([a-f0-9-]+)/i);
  const pairs = [
    failClosed('the unit moves to the HC with its new group', !!moved && moved[1] === moved[2] && moved[3] === 'LCReturnBravo', moved ? moved[0] : 'no move to the HC'),
    failClosed('the unit returns to the server', !!done && done[2] === 'true', done ? done[0] : 'no return'),
  ];
  if (!done) return pairs;
  const rows = producers.flatMap(producer => producer.rawRows.filter(row => row.fields[0] === done[1]).map(row => ({ producerId: producer.producerId, kind: row.kind, t: row.t, fields: row.fields })));
  const hcIdentity = rows.filter(row => row.producerId !== '1' && row.kind === 14).map(row => row.fields[3]);
  pairs.push(failClosed('the HC records the second group', hcIdentity.includes(done[4]), JSON.stringify(hcIdentity)));
  const server = rows.filter(row => row.producerId === '1');
  const lastClaim = server.map(row => row.kind).lastIndexOf(12);
  const afterClaim = lastClaim < 0 ? [] : server.slice(lastClaim + 1).filter(row => row.kind === 14).map(row => row.fields[3]);
  pairs.push(failClosed('the server return claim is followed by an identity row for the first group', afterClaim[0] === done[3], JSON.stringify(server.map(row => [row.kind, row.fields[3]]))));
  return pairs;
}

function uavLaser(text) {
  const done = eventsFrom(text, 'laserDone')[0] ?? null;
  const on = eventsFrom(text, 'laserState').filter(line => /-on /.test(line));
  const pairs = [
    failClosed('laser script completed', done !== null, String(done)),
    exact('six laser-on observations cover server, HC and player for both owners', on.length, 6),
  ];
  for (const line of on) {
    pairs.push(failClosed(`controlled UAV laser suppressed: ${line.slice(0, 40)}`, /laserTarget=true .* provided=0 /.test(line), line));
  }
  if (on.length === 0) pairs.push(failClosed('controlled UAV laser suppressed: missing', false, 'no laser-on line'));
  return pairs;
}

function scriptedEnd(text, producers) {
  const ending = text.match(/\[LCEND\] ending (\S+) ([a-f0-9-]+)/i);
  const pairs = [
    failClosed('the mission script ends the mission', !!ending, ending ? ending[0] : 'no scripted end'),
    failClosed('mission ended', /\[LC\] MPEnded server /.test(text), 'no MPEnded line'),
  ];
  if (!ending) return pairs;
  const server = producers.find(producer => producer.producerId === '1');
  const rows = server ? server.rawRows : [];
  const death = rows.findIndex(row => row.kind === 4 && row.fields[0] === ending[1]);
  const end = rows.findIndex(row => row.kind === 20);
  pairs.push(failClosed('the sealed server segment holds the death and then the mission end', death >= 0 && end > death, JSON.stringify(rows.slice(-5).map(row => ({ kind: row.kind, fields: row.fields })))));
  pairs.push(failClosed('the mission end is the last row', end >= 0 && end === rows.length - 1, `end ${end} of ${rows.length}`));
  return pairs;
}

module.exports = { instantDeath, rapidSeat, ownershipReturn, uavLaser, scriptedEnd };
