const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');
const { joinShots, chronologicalSpan, unexplainedOwnerSwitches } = require('../../tests/capture/capture_checks');
const { sealResults } = require('../../tests/lifecycle/open-checks');
const { telemetryScriptErrors } = require('./lib/script-errors');
const { readReportedLifecycle, CAPTURE } = require('../../tests/lifecycle/lifecycle-report');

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
    description: 'Telemetry capture kinds on a server, one HC and one player',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureSpec: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[CAPTURESPEC\] DONE/, 480e3);
      run.check('capture spec mission finished', !!done);
      if (!done) return;
      await run.stop();
      const reported = await readReportedLifecycle(ctx, CAPTURE, 240e3);
      run.check('API row received the shutdown phases, sealed server and client, and an open headless client', reported.ok, reported.detail);
      const exited = await run.waitForStop(300e3);
      const text = run.logs.server.text();
      const activeWatch = text.match(/\[CAPTURESPEC\] watch active (true|false) pending (true|false)/);
      run.check('sampled man is watched but not pending', !!activeWatch && activeWatch[1] === 'true' && activeWatch[2] === 'false', activeWatch ? activeWatch[0] : 'active watch state missing');
      const deletedWatch = text.match(/\[CAPTURESPEC\] watch deleted (true|false) pending (true|false)/);
      run.check('deleted man leaves both watch tables', !!deletedWatch && deletedWatch[1] === 'true' && deletedWatch[2] === 'true', deletedWatch ? deletedWatch[0] : 'deleted watch state missing');
      const seals = sealResults(text);
      const outcomes = Object.values(seals).map(results => results.join());
      run.check('every frozen producer has one drain result: the HC kicked before the stop adds none, the rest done, and the processes exited', exited && outcomes.length === 2 && outcomes.every(outcome => outcome === 'done'), JSON.stringify(seals));
      const clientSeal = run.player && run.player.rpt && fs.existsSync(run.player.rpt) ? (fs.readFileSync(run.player.rpt, 'latin1').match(/seal begin producer \S+ tick (\S+) sealed before true[\s\S]*?seal done producer \S+ status \S+ (\S+) ms (\d+)/) || []) : [];
      run.check('the client sealed mid-run answers the drain at once without sealing again', clientSeal.length > 0 && clientSeal[2] === 'done' && +clientSeal[3] < 1000, clientSeal[0] ? clientSeal[0].replace(/\s+/g, ' ').slice(-120) : 'none');
      const clean = value => String(value || '').replace(/["']/g, '');
      const runId = clean((text.match(/\[CAPTURESPEC\] run (\S+)/) || [])[1]);
      const ids = text.match(/\[CAPTURESPEC\] ids man=(\S+) rider=(\S+) veh=(\S+)/);
      const producers = readRunSegments(run, ctx, runId);
      run.check('captured segments cover every sealed producer', Object.keys(seals).every(id => producers.some(producer => producer.producerId === id)), producers.map(producer => `${producer.producerId}:${producer.segments.join('+')}`).join(','));
      const switches = unexplainedOwnerSwitches(producers);
      run.check('raw rows: an entity changes producer only after a kind 12 handoff', switches.length === 0, JSON.stringify(switches.slice(0, 5)));
      const dropped = producers.flatMap(producer => producer.rawRows.filter(row => !producer.rows.includes(row)).map(row => [producer.producerId, row.id, row.t]));
      const claims = new Set(dropped.map(([, id]) => id));
      const claimRows = producers.flatMap(producer => producer.rawRows.filter(row => row.kind === 12 && claims.has(row.id)).map(row => [producer.producerId, row.id, row.t]));
      run.check('raw rows: no kind 0 row comes from a producer that handed the entity off', dropped.length === 0, JSON.stringify({ dropped: dropped.slice(0, 5), count: dropped.length, claims: claimRows.slice(0, 8), about: producers.flatMap(producer => producer.rawRows.filter(row => row.kind !== 0 && row.kind !== 12 && claims.has(row.fields[0])).map(row => [producer.producerId, row.kind, row.fields.slice(0, 4)])).slice(0, 8) }));
      const deathProducers = new Map();
      for (const producer of producers) for (const row of producer.rawRows) if (row.kind === 4) deathProducers.set(row.fields[0], (deathProducers.get(row.fields[0]) || new Set()).add(producer.producerId));
      const sharedDeaths = [...deathProducers].filter(([, ids]) => ids.size > 1).map(([id, ids]) => `${id}:${[...ids].join('+')}`);
      run.check('each death is written by one producer', sharedDeaths.length === 0, sharedDeaths.slice(0, 5).join(',') || 'none');
      const rows = producers.flatMap(producer => producer.rows.map(row => Object.assign(row, { producerId: producer.producerId })));
      const of = (kind, id) => rows.filter(row => row.kind === kind && (id === undefined || row.fields[0] === id || row.id === id));
      const probe = id => rows.find(row => row.fields[0] === id);
      run.check('three-field row', probe('probe3') && probe('probe3').fields.length === 3, JSON.stringify(probe('probe3') && probe('probe3').fields));
      run.check('one-field row', probe('probe1') && probe('probe1').fields.length === 1);
      run.check('forty-field row', rows.some(row => row.fields.length === 40));
      run.check('nested array', probe('probeNest') && Array.isArray(probe('probeNest').fields[1]) && probe('probeNest').fields[1].join() === 'pelvis,head', JSON.stringify(probe('probeNest') && probe('probeNest').fields));
      const man = ids ? clean(ids[1]) : '';
      const rider = ids ? clean(ids[2]) : '';
      const vehicle = ids ? clean(ids[3]) : '';
      const manRows = of(0, man);
      let moved = 0;
      const moveGaps = [];
      for (let i = 1; i < manRows.length; i++) {
        if (Math.hypot(num(manRows[i].fields[1]) - num(manRows[i - 1].fields[1]), num(manRows[i].fields[2]) - num(manRows[i - 1].fields[2])) > 0.5) {
          moved++;
          moveGaps.push(manRows[i].t - manRows[i - 1].t);
        }
      }
      const sortedMoveGaps = moveGaps.slice().sort((a, b) => a - b);
      const medianGap = sortedMoveGaps.length ? sortedMoveGaps[Math.floor(sortedMoveGaps.length / 2)] : 0;
      run.check('moving AI man sampled near 2.5 Hz', moved >= 6 && medianGap >= 300 && medianGap <= 500, `moved=${moved} medianGap=${medianGap} gaps=${moveGaps.slice(0, 12).join(',')}`);
      const deathT = (rows.find(row => row.kind === 4 && row.fields[0] === man) || {}).t;
      const pose = row => row.fields.slice(1, 15).join('|');
      let rewrites = 0;
      for (let i = 1; i < manRows.length; i++) {
        const same = pose(manRows[i - 1]) === pose(manRows[i]) && manRows[i].t - manRows[i - 1].t < 4000 && manRows[i].t !== deathT;
        const next = manRows[i + 1];
        const anchor = same && next && pose(next) !== pose(manRows[i]) && next.t - manRows[i].t < 1000;
        if (same && !anchor) rewrites++;
      }
      run.check('unchanged pose is not rewritten', rewrites === 0, String(rewrites));
      const stillSpan = manRows.length >= 2 ? manRows[manRows.length - 1].t - manRows[0].t : 0;
      run.check('still man has a keep-alive', manRows.length >= 2 && stillSpan >= 5000, `rows=${manRows.length} span=${stillSpan}`);
      const aimRows = manRows.filter(row => row.fields.length >= 15);
      const aimTurns = [];
      for (let i = 1; i < aimRows.length; i++) {
        aimTurns.push(turn(azimuth(aimRows[i - 1].fields[12], aimRows[i - 1].fields[13]), azimuth(aimRows[i].fields[12], aimRows[i].fields[13])));
      }
      run.check('weapon aim changes by about 90 degrees', aimTurns.some(delta => delta >= 70 && delta <= 110), aimTurns.map(delta => delta.toFixed(1)).join(','));
      const deathIndex = rows.findIndex(row => row.kind === 4 && row.fields[0] === man);
      const afterDeath = rows.slice(deathIndex + 1).filter(row => row.kind === 0 && row.fields[0] === man);
      run.check('the body is sampled after kind 4 until it settles', deathIndex >= 0 && afterDeath.length >= 1, `index=${deathIndex} after=${afterDeath.length}`);
      const deleteIndex = rows.findIndex(row => row.kind === 29 && row.fields[0] === man);
      const afterDelete = rows.slice(deleteIndex + 1).filter(row => row.kind === 0 && row.fields[0] === man);
      run.check('kind 29 on deletion and no later sample', deleteIndex >= 0 && afterDelete.length === 0, `index=${deleteIndex} later=${afterDelete.length}`);
      run.check('one mount and one dismount', of(9, rider).length === 1 && of(10, rider).length === 1, `in=${of(9, rider).length} out=${of(10, rider).length}`);
      run.check('mount does not rewrite identity', of(14, rider).length === 1, String(of(14, rider).length));
      const mounted = of(40, rider);
      const headingTurns = [];
      for (let i = 1; i < mounted.length; i++) headingTurns.push(turn(num(mounted[i - 1].fields[3]), num(mounted[i].fields[3])));
      run.check('mounted heading stays within 1 degree when the vehicle turns', mounted.length >= 2 && headingTurns.every(delta => delta <= 1), headingTurns.map(delta => delta.toFixed(1)).join(','));
      const turrets = rows.filter(row => row.kind === 41 && row.fields[0] === vehicle);
      const turretTurns = [];
      for (let i = 1; i < turrets.length; i++) {
        turretTurns.push(turn(azimuth(turrets[i - 1].fields[4], turrets[i - 1].fields[5]), azimuth(turrets[i].fields[4], turrets[i].fields[5])));
      }
      run.check('turret traverse of about 90 degrees', turretTurns.some(delta => delta >= 70 && delta <= 110), turretTurns.map(delta => delta.toFixed(1)).join(','));
      const traverse = text.match(/\[CAPTURESPEC\] \(spec\) INFO: traverse hull (\S+) (\S+) aim (\S+) (\S+)/);
      const traverseAt = rows.findIndex(row => row.kind === 8 && row.fields[0] === 'capSpecTraverse');
      const baseline = turrets.filter(row => rows.indexOf(row) < traverseAt).at(-1);
      const traversed = turrets.filter(row => rows.indexOf(row) > traverseAt).map(row => turn(azimuth(baseline.fields[4], baseline.fields[5]), azimuth(row.fields[4], row.fields[5])));
      const stationary = traverse && turn(num(traverse[1]), num(traverse[2])) < 1 && turn(num(traverse[3]), num(traverse[4])) >= 45;
      run.check('turret traverse on a stationary hull changes kind 41 direction', !!stationary && !!baseline && traversed.some(delta => delta >= 30), `${traverse ? traverse[0] : 'no traverse log'} turns=${traversed.map(delta => delta.toFixed(1)).join(',')}`);
      const scriptErrors = [run.logs.server, ...run.logs.hcs].flatMap(log => telemetryScriptErrors(log.text()).map(error => `${log.name} ${error}`));
      if (run.player && run.player.rpt && fs.existsSync(run.player.rpt)) scriptErrors.push(...telemetryScriptErrors(fs.readFileSync(run.player.rpt, 'latin1')).map(error => `client ${error}`));
      run.check('no telemetry function script error in any RPT', scriptErrors.length === 0, scriptErrors.slice(0, 5).join('; ') || 'none');
      run.check('twin turret directions settle before sampling', /\[CAPTURESPEC\] twinStable true/.test(text));
      const twin = text.match(/\[CAPTURESPEC\] twin (\S+) (\[[^\]]*\]) ([^\s"]+) ([^\s"]+) ([^\s"]+) (\[[^\]]*\]) ([^\s"]+) ([^\s"]+) ([^\s"]+)/);
      const twinRows = twin ? rows.filter(row => row.kind === 41 && row.fields[0] === twin[1]) : [];
      const twinAim = (path) => twinRows.filter(row => JSON.stringify(row.fields[1]) === path).at(-1);
      const close = (row, x, y, z) => row && Math.hypot(num(row.fields[4]) - x, num(row.fields[5]) - y, num(row.fields[6]) - z) < 0.2;
      const twinLeft = twin && twinAim(twin[2]);
      const twinRight = twin && twinAim(twin[6]);
      const sameWeapon = twinLeft && twinRight && twinLeft.fields[3] && twinLeft.fields[3] === twinRight.fields[3];
      const aimed = twin && Math.hypot(+twin[3], +twin[4], +twin[5]) > 0.5 && Math.hypot(+twin[7], +twin[8], +twin[9]) > 0.5;
      const apart = twinLeft && twinRight && num(twinLeft.fields[4]) * num(twinRight.fields[4]) + num(twinLeft.fields[5]) * num(twinRight.fields[5]) + num(twinLeft.fields[6]) * num(twinRight.fields[6]) < 0.5;
      run.check('same weapon class on two turret paths aims apart', !!twin && sameWeapon && aimed && close(twinLeft, +twin[3], +twin[4], +twin[5]) && close(twinRight, +twin[7], +twin[8], +twin[9]) && apart, twin ? `${twin[0]} ${JSON.stringify(twinLeft && twinLeft.fields)} ${JSON.stringify(twinRight && twinRight.fields)}` : 'no twin log');
      const shots = rows.filter(row => row.kind === 1 && row.fields.length < 20);
      run.check('shot row has weapon, empty-or-muzzle, ammo and a near origin', shots.some(row => row.fields[2] && row.fields[6] && Math.abs(num(row.fields[7])) > 0), JSON.stringify(shots[0] && shots[0].fields));
      const joined = joinShots(rows);
      run.check('hit sequence joins a shot and is not 0:0', joined.ok, `hits=${joined.hits} orphans=${joined.orphans}`);
      const existing = rows.filter(row => row.kind === 21 && row.fields[0] === 'cap_spec_existing');
      run.check('one kind 21 for a marker that existed at start', existing.length === 1, String(existing.length));
      const created = rows.filter(row => row.kind === 21 && row.fields[0] === 'cap_spec_a');
      const changed = rows.filter(row => row.kind === 22 && row.fields[0] === 'cap_spec_a');
      const removed = rows.filter(row => row.kind === 23 && row.fields[0] === 'cap_spec_a');
      run.check('create, change and delete stay distinct and a recreate is a new kind 21', created.length === 2 && changed.length >= 1 && removed.length === 1, `create=${created.length} change=${changed.length} delete=${removed.length}`);
      const fuels = of(33, vehicle).map(row => num(row.fields[1]));
      run.check('a 0.005 fuel change is written and a smaller change is not', fuels.some(fuel => Math.abs(fuel - 1) < 0.002) && fuels.some(fuel => Math.abs(fuel - 0.98) < 0.01) && !fuels.some(fuel => Math.abs(fuel - 0.996) < 0.002), fuels.map(fuel => fuel.toFixed(4)).join(','));
      run.check('a client admit writes kind 26', rows.some(row => row.kind === 26 && row.fields[4] === 'client'), String(rows.filter(row => row.kind === 26).length));
      run.check('each HC admit writes kind 26 with an HC uid', rows.filter(row => row.kind === 26 && row.fields[4] === 'hc' && /^HC/.test(row.fields[2])).length === run.scenario.headlessClients, JSON.stringify(rows.filter(row => row.kind === 26).map(row => row.fields)));
      const sameNum = (a, b) => Math.abs(num(a) - num(b)) < 0.001;
      const booms = [...text.matchAll(/\[CAPTURESPEC\] boom seq=([^\s"]+) target=([^\s"]+) x=([^\s"]+) y=([^\s"]+) z=([^\s"]+) nsel=([^\s"]+)/g)];
      const explosions = rows.filter(row => row.kind === 3);
      const explosion = explosions.find(row => booms.some(boom => sameNum(row.fields[0], boom[1]) && row.fields.length === 6 && (boom[2] === 'none' ? row.fields[1] === '' : row.fields[1] === boom[2]) && Math.hypot(num(row.fields[2]) - num(boom[3]), num(row.fields[3]) - num(boom[4]), num(row.fields[4]) - num(boom[5])) <= 1 && Array.isArray(row.fields[5]) && row.fields[5].length === num(boom[6])));
      run.check('explosion row matches the logged impact', !!explosion, JSON.stringify(explosion ? explosion.fields : explosions.map(row => row.fields)) || 'none');
      const impact = text.match(/\[CAPTURESPEC\] impact seq=([^\s"]+)/);
      const paths = impact ? rows.filter(row => row.kind === 32 && sameNum(row.fields[0], impact[1])) : [];
      run.check('projectile path is shotSeq and position', paths.length >= 1 && paths.every(row => row.fields.length === 4), JSON.stringify(paths[0] && paths[0].fields));
      const woundLines = [...text.matchAll(/\[CAPTURESPEC\] wound ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+)/g)];
      const woundRow = woundLines.map(wound => rows.find(row => row.kind === 5 && row.fields[0] === wound[1] && row.fields[1] === wound[2] && row.fields[2] === wound[3] && row.fields[3] === wound[4] && row.fields.length >= 6 && wound[2] !== '' && wound[3] !== '')).find(Boolean);
      run.check('wound has shooter and instigator', !!woundRow, JSON.stringify(woundRow ? woundRow.fields : rows.filter(row => row.kind === 5).map(row => row.fields)));
      const placed = text.match(/\[CAPTURESPEC\] explosive ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+)/);
      const placeRow = placed && rows.find(row => row.kind === 16 && row.fields[0] === placed[1] && row.fields[1] === placed[2] && row.fields[2] === placed[3] && sameNum(row.fields[3], placed[4]) && sameNum(row.fields[4], placed[5]) && row.fields.length === 8 && Math.hypot(num(row.fields[5]) - num(placed[6]), num(row.fields[6]) - num(placed[7]), num(row.fields[7]) - num(placed[8])) <= 1);
      const defuseRow = placed && rows.find(row => row.kind === 17 && row.fields[0] === placed[1] && row.fields[1] === placed[2] && row.fields[2] === placed[3] && row.fields.length === 3);
      run.check('explosive placed', !!placeRow, JSON.stringify(placeRow ? placeRow.fields : rows.filter(row => row.kind === 16).map(row => row.fields)) || 'none');
      run.check('explosive defused', !!defuseRow, JSON.stringify(defuseRow && defuseRow.fields));
      const opened = rows.find(row => row.kind === 18);
      run.check('run start', !!opened && opened.fields.length === 10 && opened.fields[0] === 'Altis' && opened.fields[1] === run.missionName.replace(/\.[^.]+\.pbo$/i, '') && opened.fields[2] === 'UKSF', JSON.stringify(opened && opened.fields));
      const weatherLog = text.match(/\[CAPTURESPEC\] weather ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+)/);
      const weather = rows.filter(row => row.kind === 19);
      const gaps = [];
      for (let i = 1; i < weather.length; i++) gaps.push(weather[i].t - weather[i - 1].t);
      const weatherChanged = weatherLog ? weather.filter(row => row.fields.length === 5 && Math.abs(num(row.fields[0]) - num(weatherLog[1])) < 0.05) : [];
      run.check('weather fields and ten-second interval', weather.length >= 1 && weather.every(row => row.fields.length === 5) && gaps.every(gap => gap >= 8000) && gaps.some(gap => gap >= 15000) && weatherChanged.length >= 1, `${JSON.stringify(weatherChanged[0] && weatherChanged[0].fields)} gaps=${gaps.join(',')}`);
      const ended = rows.filter(row => row.kind === 20);
      run.check('run end has no fields', ended.length === 1 && ended[0].fields.length === 0, JSON.stringify(ended.map(row => row.fields)));
      const rifleman = rows.find(row => row.kind === 25 && row.fields[0] === 'B_Soldier_F');
      run.check('class definition', !!rifleman && rifleman.fields.join('|') === 'B_Soldier_F|CfgVehicles|Rifleman|EdSubcat_Personnel|', JSON.stringify(rifleman && rifleman.fields));
      const statics = text.match(/\[CAPTURESPEC\] statics (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) ([^\s"]+)/);
      const fact = (root, cls) => rows.find(row => row.kind === 25 && row.fields[0] === cls && row.fields[1] === root)?.fields[4];
      const facts = statics && { weapon: fact('CfgWeapons', statics[2]), magazine: fact('CfgMagazines', statics[4]), ammo: fact('CfgAmmo', statics[6]), vehicle: fact('CfgVehicles', 'B_MRAP_01_gmg_F') };
      const aceFuel = num(statics && statics[8]);
      const fuelMatches = aceFuel > 0 ? sameNum(facts && facts.vehicle, statics[8]) : !(facts && facts.vehicle);
      run.check('class facts: weapon type, magazine rounds, ammo simulation, vehicle ACE fuel capacity', !!facts && facts.weapon === statics[3] && sameNum(facts.magazine, statics[5]) && num(statics[5]) > 0 && facts.ammo === statics[7] && fuelMatches, JSON.stringify({ facts, log: statics && statics.slice(1) }));
      const shooterIdentity = statics ? of(14, clean(statics[1])) : [];
      const manIdentity = of(14, man);
      run.check('identity carries the group leader flag', manIdentity.length >= 1 && manIdentity[0].fields.length === 10 && manIdentity[0].fields[8] === '1' && shooterIdentity.some(row => row.fields[8] === '0'), JSON.stringify({ man: manIdentity.map(row => row.fields), shooter: shooterIdentity.map(row => row.fields) }));
      const hcJoin = rows.find(row => row.kind === 26 && row.fields[4] === 'hc');
      const left = rows.filter(row => row.kind === 27);
      run.check('producer left', !!hcJoin && left.some(row => row.fields.length === 1 && sameNum(row.fields[0], hcJoin.fields[0])), `${JSON.stringify(left.map(row => row.fields))} ${(text.match(/\[CAPTURESPEC\] kick[^\n]*/) || [])[0] || ''}`);
      const controlLog = text.match(/\[CAPTURESPEC\] control ([^\s"]+) ([^\s"]+) (\d+)/);
      const controls = rows.filter(row => row.kind === 28);
      const engaged = controlLog && num(controlLog[3]) > 0 && controls.find(row => row.fields.length === 3 && row.fields[0] === controlLog[1] && row.fields[1] === controlLog[2] && sameNum(row.fields[2], controlLog[3]));
      const released = controlLog && controls.find(row => row.fields.length === 3 && row.fields[0] === controlLog[1] && row.fields[1] === controlLog[2] && sameNum(row.fields[2], 0));
      run.check('control interval', !!engaged && !!released, JSON.stringify(controls.map(row => row.fields)));
      const playerPos = text.match(/\[CAPTURESPEC\] playerPos ([^\s"]+) ([^\s"]+) ([^\s"]+) water=(true|false)/);
      run.check('player stands on dry ground', !!playerPos && playerPos[4] === 'false' && num(playerPos[3]) > -0.5, playerPos ? playerPos[0] : 'none');
      const perf = rows.find(row => row.kind === 36 && row.fields.length === 2 && Number.isFinite(num(row.fields[0])) && Number.isFinite(num(row.fields[1])));
      run.check('performance', !!perf, JSON.stringify(perf && perf.fields));
      const timeLog = text.match(/\[CAPTURESPEC\] time ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+) ([^\s"]+)/);
      const clock = timeLog && rows.find(row => row.kind === 37 && row.fields.length === 7 && sameNum(row.fields[5], timeLog[1]) && sameNum(row.fields[0], timeLog[2]));
      run.check('mission time', !!clock, JSON.stringify(clock ? clock.fields : rows.filter(row => row.kind === 37).map(row => row.fields)));
      const sizeLog = text.match(/\[CAPTURESPEC\] size ([^\s"]+) ([^\s"]+)/);
      const spanMs = chronologicalSpan(rows);
      const hours = spanMs / 3600000;
      const bytes = producers.reduce((sum, producer) => sum + producer.bytes, 0);
      const shotCount = rows.filter(row => row.kind === 1 && row.fields.length < 20).length;
      const shotsPerMin = spanMs > 0 ? shotCount / (spanMs / 60000) : 0;
      run.note('bytes per operation-hour', `bytes=${bytes} perHour=${hours ? Math.round(bytes / hours) : 0} units=${sizeLog ? sizeLog[1] : '?'} vehicles=${sizeLog ? sizeLog[2] : '?'} shotsPerMin=${shotsPerMin.toFixed(2)} minutes=${(spanMs / 60000).toFixed(1)}`);
      fs.writeFileSync(path.join(ctx.out, 'capture-spec-rows.json'), JSON.stringify(rows.map(row => ({ t: row.t, producerId: row.producerId, kind: row.kind, fields: row.fields })), null, 2));
    },
  },
};
