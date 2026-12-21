const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');

module.exports = {
  'capture-rapid-seat': {
    description: 'A cargo rider switches to gunner, fires, and returns within one second',
    scenario: { player: true, headlessClients: 1, captureSeat: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCSEAT\] done (\S+) (\S+) ([\d.]+) (\S+) ([a-f0-9-]+)/i, 180e3);
      run.check('seat round trip completes within one second', !!done && +done[3] < 1, done ? done[0] : 'no seat round trip');
      const swap = await run.logs.server.waitFor(/\[LCSEAT\] swap (\S+) (\S+) (\d+) (\d+) (true|false)/, 120e3);
      run.check('occupants on different owners complete the swap', !!swap && swap[3] !== swap[4] && swap[5] === 'true', swap ? swap[0] : 'no cross-owner swap');
      const queued = await run.logs.server.waitFor(/\[LCSEAT\] queued/, 30e3);
      run.check('seat rows are queued before stop', !!queued, queued ? queued[0] : 'no queued line');
      await run.stop();
      run.check('server and HC exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const producers = done ? readRunSegments(run, ctx, done[5]) : [];
      const server = producers.find(producer => producer.producerId === '1');
      const rows = server ? server.rawRows : [];
      const seats = done ? rows.filter(row => row.kind === 9 && row.fields[0] === done[1] && row.fields[1] === done[2]) : [];
      const shots = done ? rows.filter(row => row.kind === 1 && row.fields[0] === done[1]) : [];
      const gunner = seats.findIndex(row => row.fields[2] === 'turret');
      const cargo = gunner < 0 ? -1 : seats.findIndex((row, index) => index > gunner && row.fields[2] === 'cargo');
      const inSeat = gunner >= 0 && cargo > gunner && shots.length === 1 && rows.indexOf(seats[gunner]) < rows.indexOf(shots[0]) && rows.indexOf(shots[0]) < rows.indexOf(seats[cargo]) && seats[gunner].t <= shots[0].t && shots[0].t <= seats[cargo].t;
      run.check('gunner and cargo seat rows bracket the shot', inSeat, JSON.stringify({ seats: seats.map(row => ({ t: row.t, fields: row.fields })), shots: shots.map(row => ({ t: row.t, fields: row.fields })) }));
      const partner = swap && done && producers.flatMap(producer => producer.rawRows.filter(row => row.kind === 9 && row.fields[0] === swap[2] && row.fields[1] === done[2]).map(row => ({ producerId: producer.producerId, row })));
      const riderRoles = seats.map(row => row.fields[2]);
      const partnerRoles = partner ? partner.map(item => item.row.fields[2]) : [];
      run.check('cross-owner swap records one seat change per occupant without poll duplicates', JSON.stringify(riderRoles) === JSON.stringify(['cargo', 'turret', 'cargo', 'turret', 'cargo']) && JSON.stringify(partnerRoles) === JSON.stringify(['cargo', 'turret']) && partner.every(item => item.producerId !== '1'), JSON.stringify({ riderRoles, partner: partner && partner.map(item => ({ producerId: item.producerId, fields: item.row.fields })) }));
      fs.writeFileSync(path.join(ctx.out, 'seat-rows.json'), JSON.stringify({ seats, shots, partner }, null, 2));
    },
  },
};
