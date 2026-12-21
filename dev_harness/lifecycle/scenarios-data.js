const fs = require('fs');
const { sleep, fullKey, order, afterShutdown } = require('../../tests/lifecycle/checks');
const { probes } = require('./lib/logs');
const { parseSqf, diff } = require('./lib/sqf');
const { terminalBody } = require('../../tests/persistence/terminal-body');
const { SAVE_SKIPPED } = require('../../tests/lifecycle/forbidden-lines');

async function waitPlayerStats(ctx, sessionId, uid) {
  const deadline = Date.now() + 60e3;
  let stats = null;
  while (Date.now() < deadline) {
    stats = ctx.db('statistics', { sessionId });
    if (stats && stats.players && stats.players[uid]) return stats;
    await sleep(500);
  }
  return stats;
}

const PLAYER_FIELDS = { vehicle: 1, loadout: 4, earplugs: 7, attached: 8, radios: 9 };
const WOUND_FIELDS = ['openwounds', 'bandagedwounds', 'stitchedwounds', 'bodypartdamage', 'fractures', 'tourniquets', 'bloodvolume', 'medications'];

function woundProblems(saved, restored) {
  const byName = pairs => Object.fromEntries((pairs || []).map(([key, value]) => [key, value]));
  const before = byName(saved);
  const after = byName(restored);
  if (!(before.ace_medical_openwounds || []).length) return ['the saved player had no open wound to restore'];
  return WOUND_FIELDS.flatMap(field => {
    const key = `ace_medical_${field}`;
    if (!(key in after)) return [`${field} missing after restore`];
    return diff(before[key], after[key], 1e-3).map(problem => `${field}: ${problem}`);
  });
}


function events(run, name) {
  const out = [];
  let pending = null;
  for (const p of probes(run.logs.server).filter(p => p.event === name)) {
    const part = p.data.match(/^#part (\d+) (\d+) \|(.*)\|$/);
    if (!part) { out.push(p.data); continue; }
    if (+part[1] === 0) pending = '';
    if (pending === null) continue;
    pending += part[3];
    if (+part[1] === +part[2] - 1) { out.push(pending); pending = null; }
  }
  return out;
}

function keyed(lines) {
  return Object.fromEntries(lines.map(line => {
    const space = line.indexOf(' ');
    return [line.slice(0, space), parseSqf(line.slice(space + 1))];
  }));
}

async function waitEvent(run, name, timeoutMs) {
  const hit = await run.logs.server.waitFor(new RegExp(`\\[LC\\] ${name} server `), timeoutMs);
  return hit ? events(run, name)[0] ?? null : null;
}

function sessionId(run) {
  const hit = run.logs.server.text().match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : null;
}

const SCENARIOS = {
  roundtrip: {
    description: 'Every saved object, player, marker, deletion and custom serializer field survives stop and relaunch',
    scenario: { objects: 5, roundTrip: true, createOnce: true },
    async run(run, ctx) {
      run.check('player prepared and shutdown action triggered', await waitEvent(run, 'rtReady', 180e3) !== null);
      const quadId = await waitEvent(run, 'quadId', 5e3);
      const grenadeIds = parseSqf(await waitEvent(run, 'grenadeIds', 5e3) || '[]');
      await afterShutdown(run, ctx, { boxes: 5 });
      const before = keyed(events(run, 'rtA'));
      const playerBefore = keyed(events(run, 'playerData'));
      run.check('captured objects before shutdown', Object.keys(before).length >= 5, Object.keys(before).length);
      run.check('captured the player at disconnect', playerBefore[run.playerUid], Object.keys(playerBefore).join(','));

      await run.relaunch('reloaded');
      const after = keyed(await run.logs.server.waitForCount(/\[LC\] rtB /, Object.keys(before).length, 120e3).then(() => events(run, 'rtB')));
      for (const [id, data] of Object.entries(before)) {
        const reloaded = after[id];
        const settledHeight = reloaded && Math.abs(data[2][2] - reloaded[2][2]) < 0.1;
        const settledOrientation = reloaded && diff(data[3], reloaded[3], 0.02).length === 0;
        const settled = reloaded && Object.assign([...reloaded], settledOrientation ? { 3: data[3] } : {}, settledHeight ? { 2: [reloaded[2][0], reloaded[2][1], data[2][2]] } : {});
        const problems = reloaded ? diff(data, settled, 2e-3) : ['missing after reload'];
        run.check(`object ${data[1]} round-trips every field`, problems.length === 0, problems.slice(0, 6).join(' | '));
      }
      const extra = Object.keys(after).filter(id => !before[id]);
      run.check('no persistent objects appear that were not saved', extra.length === 0, extra.join(','));
      const deleted = parseSqf((events(run, 'deletedLoaded')[0]) || '[]');
      run.check('destroyed vehicle recorded as deleted', deleted.includes(quadId), `${quadId} in ${JSON.stringify(deleted)}`);
      run.check('deleted Eden object recorded as deleted', grenadeIds.length === 1 && deleted.includes(grenadeIds[0]), JSON.stringify(grenadeIds));
      run.check('deleted Eden object stays deleted after reload', events(run, 'grenadeBoxes')[0] === '0', events(run, 'grenadeBoxes')[0]);

      const markers = parseSqf(events(run, 'markersLoaded')[0] || '[]');
      const poly = markers.find(m => m[0] === '_USER_DEFINED #0/992/1');
      run.check('polyline marker reloads with its points', poly && diff(poly[5], [3000, 3000, 3050.5, 3020.25, 3100, 2990]).length === 0, JSON.stringify(poly));
      run.check('deleted marker does not reload', !markers.some(m => m[0] === '_USER_DEFINED #0/993/1'), markers.map(m => m[0]).join(','));
      const custom = events(run, 'customLoaded')[0];
      const expected = events(run, 'customExpected')[0];
      const customProblems = custom && custom !== '"none"' ? diff(parseSqf(expected), parseSqf(custom), 1e-6) : ['custom serializer data never loaded'];
      run.check('custom serializer data round-trips exactly', customProblems.length === 0, `${customProblems.join(' | ')} loaded ${custom}`);

      const restoredLine = await waitEvent(run, 'playerRestored', 150e3);
      const restored = restoredLine && keyed([restoredLine])[run.playerUid];
      const saved = playerBefore[run.playerUid];
      run.check('player received redeploy data', events(run, 'redeployData').length > 0, events(run, 'noRedeployData').length ? 'client timed out waiting' : '');
      if (restored && saved) {
        for (const [field, index] of Object.entries(PLAYER_FIELDS)) {
          const problems = diff(saved[index], restored[index], 1e-3);
          run.check(`player ${field} restored`, problems.length === 0, problems.slice(0, 4).join(' | '));
        }
        run.check('player position restored within 3 m', diff(saved[0], restored[0], 0).length === 0 || Math.hypot(...saved[0].map((v, n) => v - restored[0][n])) < 3, `${JSON.stringify(saved[0])} vs ${JSON.stringify(restored[0])}`);
        const wounds = woundProblems(saved[6], restored[6]);
        run.check('player wounds, damage, and treatment restored', wounds.length === 0, wounds.slice(0, 4).join(' | '));
      } else {
        run.check('player state captured after redeploy', false, restoredLine || 'no playerRestored line');
      }
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 5 });
    },
  },
  'partial-save': {
    description: 'A shutdown capture past its deadline runs to completion and is not partial',
    scenario: { objects: 600, createOnce: true, saveProxy: 'pass' },
    async run(run, ctx) {
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 600 });
      fs.rmSync(ctx.saveRequestFile, { force: true });
      const key = fullKey(run.scenario.persistenceKey, run.scenario.world);
      const before = ctx.db('persistence-document', { key });
      run.scenario.captureFreeze = 1;
      await run.relaunch('reloaded');
      await run.stop();
      const exited = await run.waitForStop(300e3);
      run.check('server and HC processes exit', exited, run.ownProcesses().map(p => p.pid).join(','));
      const outcome = run.logs.server.lines(/Shutdown save outcome/).join(' | ');
      run.check('save outcome reported delivered', /outcome: delivered/.test(outcome), outcome);
      run.check('partial capture was not skipped', !run.logs.server.has(SAVE_SKIPPED));
      const ended = run.logs.server.lines(/Sending mission_ended/).join(' | ');
      run.check('mission_ended reports saved=true', /saved: true/.test(ended), ended);
      const doc = ctx.db('persistence', { key });
      run.check('API keeps all 600 boxes after a partial capture', doc && doc.typeCounts.Box_NATO_Ammo_F === 600, JSON.stringify(doc && doc.typeCounts));
      const after = ctx.db('persistence-document', { key });
      const ids = parseSqf(events(run, 'partialIds')[0] || '[]');
      const find = (session, id) => session && (session.objects || []).find(object => object._id === id || object.id === id);
      const [reached, unreached] = ids;
      const oldReached = find(before, reached), newReached = find(after, reached);
      const oldUnreached = find(before, unreached), newUnreached = find(after, unreached);
      const [overshoot, phase, capturing, queued] = (events(run, 'capturePastDeadline')[0] || '').split(' ');
      run.check('capture was still running with the second object queued past its deadline', +overshoot > 0 && phase === 'capture' && capturing === 'true' && queued === 'true', events(run, 'capturePastDeadline')[0] || 'no capturePastDeadline line');
      const body = terminalBody(ctx.saveRequestFile);
      run.check('the persistence_save request at the HTTP boundary is not partial', !!body && body.event.partial === false, body && JSON.stringify(body.event.partial));
      run.check('a reached object was updated by this save', !!oldReached && !!newReached && oldReached.customName !== 'partial-save-changed' && newReached.customName === 'partial-save-changed', `${reached}: ${oldReached && oldReached.customName} -> ${newReached && newReached.customName}`);
      run.check('the second object was also updated', !!oldUnreached && !!newUnreached && oldUnreached.customName !== 'partial-save-changed' && newUnreached.customName === 'partial-save-changed', `${unreached}: ${oldUnreached && oldUnreached.customName} -> ${newUnreached && newUnreached.customName}`);
    },
  },
  stats: {
    description: 'Shots, hits, kills (player and HC AI), vehicle damage, explosives, medical states and movement reach Mongo with the right totals',
    scenario: { objects: 0, stats: true },
    async run(run, ctx) {
      const done = await waitEvent(run, 'statsDone', 400e3);
      run.check('statistics script completed', done !== null, `fired ${events(run, 'fired')[0]} medical ${events(run, 'medical')[0]} owners ${events(run, 'aiOwners')[0]}`);
      if (done === null) return;
      const [, shots] = parseSqf(done);
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 0 });
      const o = order(run, [/\[LC\] statsDone/, /Sending mission_ended/]);
      run.check('last shots happen before mission_ended', o.ok, o.at.join(','));
      const id = sessionId(run);
      const stats = await waitPlayerStats(ctx, id, run.playerUid);
      run.note('statistics', JSON.stringify(stats).slice(0, 4000));
      const combat = stats.combat.types, lifecycle = stats.lifecycle.types;
      for (const type of ['shot', 'hit', 'kill', 'combatDamage']) run.check(`combat ${type} events stored`, combat[type] > 0, JSON.stringify(combat));
      for (const type of ['unconscious', 'cardiacArrest', 'coma', 'explosivePlaced']) run.check(`lifecycle ${type} events stored`, lifecycle[type] > 0, JSON.stringify(lifecycle));
      const player = stats.players[run.playerUid];
      run.check('player mission stats aggregated', player, Object.keys(stats.players).join(','));
      if (!player) return;
      run.check(`total shots equal the ${shots} the client fired`, player.totalShots === shots, player.totalShots);
      const owners = (events(run, 'aiOwners')[0] || '').match(/^(\d+) (\d+) hc=\[(\d+)\]$/);
      run.check('second AI was owned by the HC when fired on', owners && owners[2] === owners[3] && owners[1] !== owners[3], events(run, 'aiOwners')[0]);
      run.check('both AI died', events(run, 'fired')[0] === '[false,false]', events(run, 'fired')[0]);
      run.check('hits recorded on infantry and the tank', (player.hitsByTargetType.infantry ?? 0) >= 2 && (player.hitsByTargetType.vehicle ?? 0) >= 1, JSON.stringify(player.hitsByTargetType));
      run.check('both AI kills credited, including the HC-owned AI', (player.kills.direct + player.kills.indirect) === 2, JSON.stringify(player.kills));
      run.check('explosive placements counted', player.explosivesPlaced >= 1, player.explosivesPlaced);
      run.check('wounds counted', player.timesWounded >= 1, JSON.stringify(player.woundsByBodyPart));
      run.check('unconscious, cardiac arrest and coma counted', player.timesUnconscious >= 1 && player.timesInCardiacArrest >= 1 && player.timesInComa >= 1,
        `${player.timesUnconscious}/${player.timesInCardiacArrest}/${player.timesInComa}`);
      run.check('distance on foot and in vehicle sampled', player.distanceOnFoot > 50 && player.distanceInVehicle > 200, `${player.distanceOnFoot} / ${player.distanceInVehicle}`);
      run.check('fuel use sampled', player.totalFuelLitres > 0, player.totalFuelLitres);
      run.check('vehicle damage dealt recorded', player.totalDamageDealt > 0, player.totalDamageDealt);
    },
  },
  uavstats: {
    description: 'A player Reaper gunner fires a Hellfire with the UAV crew on the server, then on the HC; each machine logs the ACE event, locality and credited shooter',
    scenario: { objects: 0, uavStats: true },
    async run(run, ctx) {
      const done = await waitEvent(run, 'uavDone', 300e3);
      for (const name of ['uavSpawned', 'uavPhaseReady', 'uavTransfer', 'uavControlled', 'uavFireAttempt', 'uavFireSkip', 'uavFired', 'uavFiredEvent', 'uavBufferAfter', 'uavPhaseDone', 'entityKilled']) {
        for (const line of events(run, name)) run.note(name, line);
      }
      run.check('uav script completed', done !== null, done);
      if (done === null) return;
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 0 });
      const stats = await waitPlayerStats(ctx, sessionId(run), run.playerUid);
      run.note('statistics', JSON.stringify(stats).slice(0, 4000));
      const player = stats.players[run.playerUid];
      run.check('player mission stats aggregated', player, Object.keys(stats.players).join(','));
      if (!player) return;
      run.check('both Hellfire shots credited to the gunner', player.totalShots === 2, player.totalShots);
    },
  },
  uavlaser: {
    description: 'A player Reaper gunner lases with the UAV crew on the server, then on the HC; every machine logs the Zeus UAV-laser provider state',
    scenario: { objects: 0, uavLaser: true },
    async run(run) {
      const done = await waitEvent(run, 'laserDone', 300e3);
      for (const name of ['laserPhaseReady', 'laserOnAttempt', 'laserState']) {
        for (const line of events(run, name)) run.note(name, line);
      }
      run.check('laser script completed', done !== null, done);
      const on = events(run, 'laserState').filter(line => /-on /.test(line));
      run.check('six laser-on observations cover server, HC and player for both owners', on.length === 6, String(on.length));
      for (const line of on) run.check(`controlled UAV laser suppressed: ${line.slice(0, 40)}`, /laserTarget=true .* provided=0 /.test(line), line);
    },
  },
};

module.exports = SCENARIOS;
