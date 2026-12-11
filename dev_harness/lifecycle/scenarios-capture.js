const fs = require('fs');
const path = require('path');
const { readRun } = require('./lib/spool');

function azimuth(x, y) {
  return Math.atan2(+x, +y) * 180 / Math.PI;
}

function turn(a, b) {
  let delta = Math.abs(a - b) % 360;
  if (delta > 180) delta = 360 - delta;
  return delta;
}

function num(value) {
  return typeof value === 'number' ? value : +value;
}

module.exports = {
  'capture-spec': {
    description: 'Revised telemetry capture kinds on a server, one HC and one player',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureSpec: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[CAPTURESPEC\] DONE/, 360e3);
      run.check('capture spec mission finished', !!done);
      if (!done) return;
      const text = run.logs.server.text();
      const clean = value => String(value || '').replace(/["']/g, '');
      const runId = clean((text.match(/\[CAPTURESPEC\] run (\S+)/) || [])[1]);
      const ids = text.match(/\[CAPTURESPEC\] ids man=(\S+) rider=(\S+) veh=(\S+)/);
      let root = path.join(ctx.vars.SERVER_PATH_DEV, 'uksf_telemetry');
      let producers = readRun(root).filter(producer => producer.runId === runId);
      if (!producers.some(producer => producer.rows.length)) {
        const exe = (text.match(/"([^"]+arma3server_x64.exe)"/) || [])[1];
        if (exe) {
          root = path.join(path.dirname(exe), 'uksf_telemetry');
          producers = readRun(root).filter(producer => producer.runId === runId);
        }
      }
      const rows = producers.flatMap(producer => producer.rows);
      const of = (kind, id) => rows.filter(row => row.kind === kind && (id === undefined || row.fields[0] === id || row.id === id));
      const probe = id => rows.find(row => row.fields[0] === id);
      run.check('T-F1 three-field row', probe('probe3') && probe('probe3').fields.length === 3, JSON.stringify(probe('probe3') && probe('probe3').fields));
      run.check('T-F1 one-field row', probe('probe1') && probe('probe1').fields.length === 1);
      run.check('T-F1 forty-field row', rows.some(row => row.fields.length === 40));
      run.check('T-F1 nested array', probe('probeNest') && Array.isArray(probe('probeNest').fields[1]) && probe('probeNest').fields[1].join() === 'pelvis,head', JSON.stringify(probe('probeNest') && probe('probeNest').fields));
      const man = ids ? clean(ids[1]) : '';
      const rider = ids ? clean(ids[2]) : '';
      const vehicle = ids ? clean(ids[3]) : '';
      const manRows = of(0, man);
      let moved = 0;
      for (let i = 1; i < manRows.length; i++) {
        if (Math.hypot(num(manRows[i].fields[1]) - num(manRows[i - 1].fields[1]), num(manRows[i].fields[2]) - num(manRows[i - 1].fields[2])) > 0.5) moved++;
      }
      run.check('T-0a moving man sampled near 5 Hz', moved >= 12, String(moved));
      const deathT = (rows.find(row => row.kind === 4 && row.fields[0] === man) || {}).t;
      const pose = row => row.fields.slice(1, 15).join('|');
      let rewrites = 0;
      for (let i = 1; i < manRows.length; i++) {
        const same = pose(manRows[i - 1]) === pose(manRows[i]) && manRows[i].t - manRows[i - 1].t < 4000 && manRows[i].t !== deathT;
        const next = manRows[i + 1];
        const anchor = same && next && pose(next) !== pose(manRows[i]) && next.t - manRows[i].t < 1000;
        if (same && !anchor) rewrites++;
      }
      run.check('T-0c unchanged pose is not rewritten', rewrites === 0, String(rewrites));
      const stillSpan = manRows.length >= 2 ? manRows[manRows.length - 1].t - manRows[0].t : 0;
      run.check('T-0d still man has a keep-alive', manRows.length >= 2 && stillSpan >= 5000, `rows=${manRows.length} span=${stillSpan}`);
      const aimRows = manRows.filter(row => row.fields.length >= 15);
      const aimTurns = [];
      for (let i = 1; i < aimRows.length; i++) {
        aimTurns.push(turn(azimuth(aimRows[i - 1].fields[12], aimRows[i - 1].fields[13]), azimuth(aimRows[i].fields[12], aimRows[i].fields[13])));
      }
      run.check('T-aim weapon aim changes by about 90 degrees', aimTurns.some(delta => delta >= 70 && delta <= 110), aimTurns.map(delta => delta.toFixed(1)).join(','));
      const deathIndex = rows.findIndex(row => row.kind === 4 && row.fields[0] === man);
      const afterDeath = rows.slice(deathIndex + 1).filter(row => row.kind === 0 && row.fields[0] === man);
      run.check('T-0e one final sample after kind 4', deathIndex >= 0 && afterDeath.length === 1, `index=${deathIndex} after=${afterDeath.length}`);
      const deleteIndex = rows.findIndex(row => row.kind === 29 && row.fields[0] === man);
      const afterDelete = rows.slice(deleteIndex + 1).filter(row => row.kind === 0 && row.fields[0] === man);
      run.check('T-0e kind 29 on deletion and no later sample', deleteIndex >= 0 && afterDelete.length === 0, `index=${deleteIndex} later=${afterDelete.length}`);
      run.check('T-9 one mount and one dismount', of(9, rider).length === 1 && of(10, rider).length === 1, `in=${of(9, rider).length} out=${of(10, rider).length}`);
      run.check('T-14a mount does not rewrite identity', of(14, rider).length === 1, String(of(14, rider).length));
      const mounted = of(40, rider);
      const headingTurns = [];
      for (let i = 1; i < mounted.length; i++) headingTurns.push(turn(num(mounted[i - 1].fields[3]), num(mounted[i].fields[3])));
      run.check('T-40 mounted heading stays within 1 degree when the vehicle turns', mounted.length >= 2 && headingTurns.every(delta => delta <= 1), headingTurns.map(delta => delta.toFixed(1)).join(','));
      const turrets = rows.filter(row => row.kind === 41 && row.fields[0] === vehicle);
      const turretTurns = [];
      for (let i = 1; i < turrets.length; i++) {
        turretTurns.push(turn(azimuth(turrets[i - 1].fields[4], turrets[i - 1].fields[5]), azimuth(turrets[i].fields[4], turrets[i].fields[5])));
      }
      run.check('T-41 turret traverse of about 90 degrees', turretTurns.some(delta => delta >= 70 && delta <= 110), turretTurns.map(delta => delta.toFixed(1)).join(','));
      const shots = rows.filter(row => row.kind === 1 && row.fields.length < 20);
      run.check('T-1 shot row has weapon, empty-or-muzzle, ammo and a near origin', shots.some(row => row.fields[2] && row.fields[6] && Math.abs(num(row.fields[7])) > 0), JSON.stringify(shots[0] && shots[0].fields));
      const shotSeqs = new Set(shots.map(row => String(row.fields[1])));
      const hits = rows.filter(row => (row.kind === 2 || row.kind === 3) && shotSeqs.has(String(row.fields[0])));
      const orphans = rows.filter(row => (row.kind === 2 || row.kind === 3) && /^\d+:\d+$/.test(String(row.fields[0])) && !shotSeqs.has(String(row.fields[0])));
      run.check('T-J2 hit sequence joins a shot and is not 0:0', orphans.length === 0 && hits.every(row => String(row.fields[0]) !== '0') && shots.every(row => String(row.fields[1]) !== '0'), `hits=${hits.length} orphans=${orphans.length}`);
      const existing = rows.filter(row => row.kind === 21 && row.fields[0] === 'cap_spec_existing');
      run.check('T-21a one kind 21 for a marker that existed at start', existing.length === 1, String(existing.length));
      const created = rows.filter(row => row.kind === 21 && row.fields[0] === 'cap_spec_a');
      const changed = rows.filter(row => row.kind === 22 && row.fields[0] === 'cap_spec_a');
      const removed = rows.filter(row => row.kind === 23 && row.fields[0] === 'cap_spec_a');
      run.check('T-21b create, change and delete stay distinct and a recreate is a new kind 21', created.length === 2 && changed.length >= 1 && removed.length === 1, `create=${created.length} change=${changed.length} delete=${removed.length}`);
      const fuels = of(33, vehicle).map(row => num(row.fields[1]));
      run.check('T-33 a 0.005 fuel change is written and a smaller change is not', fuels.some(fuel => Math.abs(fuel - 1) < 0.002) && fuels.some(fuel => Math.abs(fuel - 0.98) < 0.01) && !fuels.some(fuel => Math.abs(fuel - 0.996) < 0.002), fuels.map(fuel => fuel.toFixed(4)).join(','));
      run.check('T-26 a client admit writes kind 26', rows.some(row => row.kind === 26 && row.fields[4] === 'client'), String(rows.filter(row => row.kind === 26).length));
      fs.writeFileSync(path.join(ctx.out, 'capture-spec-rows.json'), JSON.stringify(rows.map(row => ({ t: row.t, kind: row.kind, fields: row.fields })), null, 2));
    },
  },
};
