const fs = require('fs');
const path = require('path');
const { parseSqf } = require('./lib/sqf');
const { stampValue } = require('../../tests/capture/spool');
const { readRunSegments } = require('../../tests/capture/captured');
const { kitFailures, strictReturnFailures, lifeIdFailures, changedLifeFailures, claimWindowFailures, windowFailures, deathOrder, expectProducers, offWindowFailures, afterDeletion, classRowFailures, armed, isSnapshot, cutAt, stripLoadout } = require('../../tests/capture/loadout-rows');

const PLAYER_STEPS = ['spawn', 'ammo', 'weapon', 'magazine', 'headgear', 'headgear-back', 'goggles', 'backpack', 'holster', 'unpack', 'back-on', 'still-on', 'revert-on'];
const RETURNS = ['back-on', 'still-on', 'revert-on'];

function checkpointsFrom(text, pattern) {
  const found = new Map();
  for (const match of text.matchAll(pattern)) {
    found.set(match[1], { name: match[1], id: match[2], stamp: stampValue(JSON.parse(match[3])).ms, loadout: parseSqf(match[4]) });
  }
  return found;
}

function sequence(found, names, rows) {
  return names.map(name => found.get(name)).filter(Boolean).map(step => ({
    ...step,
    at: cutAt(rows, step.stamp),
  }));
}

function sameKit(left, right) {
  return !!left && !!right && JSON.stringify(left.loadout) === JSON.stringify(right.loadout);
}

function settled(rows, id, found, first, names) {
  if (!found.has(first)) return [`missing ${first}`];
  return kitFailures(rows, id, found.get(first), sequence(found, names, rows));
}

function strictReturns(failures, rows, id, found, names) {
  for (const name of names) if (!found.has(name)) failures.push(`missing ${name}`);
  const steps = sequence(found, names, rows);
  if (steps.length) failures.push(...strictReturnFailures(rows, id, steps));
}

module.exports = {
  'capture-loadout': {
    description: 'Player and AI loadouts are full snapshots at each trigger. Area off writes none. Area return and an ownership claim each write one current snapshot, including an unchanged or restored kit.',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureLoadout: true, respawnOnStart: 1, respawnDelay: 3 },
    async run(run, ctx) {
      const finished = await run.logs.server.waitFor(/\[LCLOADOUT\] (done|fail respawn)/, 420e3);
      const done = finished && finished[0].includes('done') ? finished : null;
      run.check('loadout mission finished', !!done, finished ? finished[0] : 'no completion line');
      if (!done) return;
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server still running after drain');
      const text = run.logs.server.text();
      const runId = (text.match(/\[LCLOADOUT\] run ([a-f0-9-]+)/i) || [])[1];
      const goneId = (text.match(/\[LCLOADOUT\] gone (\S+)/) || [])[1];
      const flashId = (text.match(/\[LCLOADOUT\] flash (\S+)/) || [])[1];
      const steps = checkpointsFrom(text, /\[LCLOADOUT\] step (\S+) (\S+) (\[[\d,]+\]) (\[.*\])\s*$/gm);
      const ai = checkpointsFrom(text, /\[LCLOADOUT\] ai (\S+) (\S+) (\[[\d,]+\]) (\[.*\])\s*$/gm);
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      const player = sequence(steps, PLAYER_STEPS, []);
      const playerId = player[0] && player[0].id;
      const strays = player.filter(step => step.id !== playerId).map(step => `${step.name} ${step.id}`);
      run.check('every player checkpoint was logged on one unit before respawn', player.length === PLAYER_STEPS.length && steps.has('respawn') && !strays.length, `${[...steps.keys()].join(',') || 'none'} spawn ${playerId} other units ${strays.join(', ') || 'none'}`);
      const lifeOf = (name, firstName) => ({
        name,
        id: steps.has(name) ? steps.get(name).id : '',
        firstId: steps.has(firstName) ? steps.get(firstName).id : '',
      });
      const lives = [lifeOf('spawn', 'spawn-first'), lifeOf('respawn', 'respawn-first'), lifeOf('respawn-same', 'respawn-same-first')];
      const bound = lifeIdFailures(lives);
      run.check('each life binds its first kit to the settled unit and each respawn is a new id', bound.length === 0, bound.join('; ') || lives.map(life => `${life.name} ${life.id}`).join(' -> '));
      const respawnId = lives[1].id;
      const owners = producers.filter(producer => producer.rawRows.some(row => isSnapshot(row, playerId))).map(producer => producer.producerId);
      const loadoutIds = [...new Set(producers.flatMap(producer => (producer.rawRows || []).filter(row => isSnapshot(row)).map(row => `${producer.producerId}:${row.fields[0]}`)))].slice(0, 24);
      const producerSummary = producers.map(producer => `${producer.producerId}:${(producer.rawRows || []).filter(row => isSnapshot(row)).length}`).join(',');
      const playerProducer = owners.length === 1 && owners[0] !== '1' ? owners[0] : '';
      run.check('the player rows come from one client producer', !!playerProducer, `${JSON.stringify(owners)} producers ${producerSummary || 'none'} ids ${loadoutIds.join(' ') || 'none'}`);
      const rowsOf = id => (producers.find(producer => producer.producerId === id) || { rawRows: [] }).rawRows;
      const playerRows = rowsOf(playerProducer);
      const playerSteps = sequence(steps, PLAYER_STEPS, playerRows);
      const playerFailures = playerId ? settled(playerRows, playerId, steps, 'spawn-first', PLAYER_STEPS) : ['no player checkpoints'];
      const [spawnStep, ammoStep] = playerSteps;
      if (spawnStep && ammoStep) playerFailures.push(...windowFailures(playerRows, playerId, [{ name: 'ammo', from: spawnStep.at, to: ammoStep.at, count: 0, loadout: ammoStep.loadout }]));
      strictReturns(playerFailures, playerRows, playerId, steps, RETURNS);
      run.check('the first player kind 47 is the spawn kit, the last before each checkpoint is the settled kit, and an ammo change writes none', playerFailures.length === 0, `${playerFailures.join('; ') || 'ok'}; ${playerRows.filter(row => isSnapshot(row, playerId)).length} kind 47`);
      run.check('the player kit was unchanged across the second off', sameKit(steps.get('still-off'), steps.get('still-on')), 'still-off and still-on differ');
      run.check('the player kit was changed and then restored across the third off', steps.has('revert-changed') && !sameKit(steps.get('revert-changed'), steps.get('revert-on')) && sameKit(steps.get('still-on'), steps.get('revert-on')), 'revert logs do not show a change and a restore');
      for (const name of ['respawn', 'respawn-same']) {
        const id = steps.has(name) ? steps.get(name).id : '';
        const settledNames = name === 'respawn' ? ['respawn', 'respawn-changed'] : [name];
        const respawned = id ? [...expectProducers(producers, id, [playerProducer]), ...settled(playerRows, id, steps, `${name}-first`, settledNames)] : [`no ${name} checkpoint`];
        run.check(`${name}: the first kind 47 is the respawn kit on the client and the last is the settled kit`, respawned.length === 0, `${respawned.join('; ') || 'ok'}; ${playerRows.filter(row => isSnapshot(row, id)).length} kind 47`);
      }
      run.check('both respawns start from the same kit', sameKit(steps.get('respawn-first'), steps.get('respawn-same-first')), 'respawn-first and respawn-same-first differ');
      const changed = [];
      const respawnLife = steps.has('respawn') && steps.has('respawn-first') && steps.has('revert-on')
        ? changedLifeFailures(playerRows, steps.get('respawn').id, steps.get('respawn-first'), steps.get('revert-on'))
        : ['missing respawn life kit'];
      const changedLife = steps.has('respawn-same') && steps.has('respawn-same-first') && steps.has('respawn-changed')
        ? changedLifeFailures(playerRows, steps.get('respawn-same').id, steps.get('respawn-same-first'), steps.get('respawn-changed'))
        : ['missing changed-kit respawn'];
      changed.push(...respawnLife, ...changedLife);
      run.check('a respawned life\'s first kind 47 is the observed new kit and differs from the previous life\'s last kit', changed.length === 0, changed.join('; ') || 'ok');
      const glasses = classRowFailures(playerRows, 'G_Bandanna_blk', 'CfgGlasses');
      run.check('G_Bandanna_blk has one kind 25 rooted in CfgGlasses', glasses.length === 0, glasses.join('; ') || 'ok');
      const cargoCount = playerRows.some(row => isSnapshot(row) && row.fields.some(field => String(field).includes('G_Bandanna_khk*1')));
      const cargoGlasses = [...classRowFailures(playerRows, 'G_Bandanna_khk', 'CfgGlasses'), ...(cargoCount ? [] : ['G_Bandanna_khk*1 missing from cargo'])];
      run.check('a spare G_Bandanna_khk in the backpack is kind 25 from CfgGlasses with count 1', cargoGlasses.length === 0, cargoGlasses.join('; ') || 'ok');
      const homeId = ai.has('home-start') ? ai.get('home-start').id : '';
      const homeOwners = producers.filter(producer => producer.rawRows.some(row => row.kind === 47 && row.fields[0] === homeId)).map(producer => producer.producerId);
      const hcProducer = homeOwners.find(id => id !== '1' && id !== playerProducer) || '';
      const paused = offWindowFailures(producers, ['1', playerProducer, hcProducer].filter(Boolean));
      run.check('every off interval on server, HC and client has no kind 47', paused.length === 0 && !!hcProducer, paused.join('; ') || (hcProducer ? 'ok' : 'no HC producer'));
      const aiFailures = [];
      const serverRows = rowsOf('1');
      const tracked = (name, names) => {
        if (!ai.has(name)) {
          aiFailures.push(`no ${name}`);
          return;
        }
        const id = ai.get(name).id;
        aiFailures.push(...expectProducers(producers, id, ['1']));
        aiFailures.push(...settled(serverRows, id, ai, name, names));
      };
      tracked('kept-start', ['kept-start', 'kept-on']);
      const unitId = name => ai.has(name) ? ai.get(name).id : '';
      strictReturns(aiFailures, serverRows, unitId('kept-start'), ai, ['kept-on']);
      tracked('new-on', ['new-on']);
      strictReturns(aiFailures, serverRows, unitId('new-on'), ai, ['new-on']);
      tracked('plain-start', ['plain-start', 'plain-on', 'plain-again']);
      strictReturns(aiFailures, serverRows, unitId('plain-start'), ai, ['plain-on', 'plain-again']);
      tracked('flip-start', ['flip-start', 'flip-still', 'flip-on']);
      strictReturns(aiFailures, serverRows, unitId('flip-start'), ai, ['flip-still', 'flip-on']);
      run.check('AI area returns write one current kind 47 and nothing while off', aiFailures.length === 0, aiFailures.join('; ') || 'ok');
      run.check('the plain AI kit was unchanged across off', sameKit(ai.get('plain-start'), ai.get('plain-on')), 'plain-start and plain-on differ');
      run.check('the flip AI kit was changed and then restored across off', ai.has('flip-changed') && !sameKit(ai.get('flip-changed'), ai.get('flip-on')) && sameKit(ai.get('flip-start'), ai.get('flip-on')), 'flip logs do not show a change and a restore');
      const gone = goneId ? [...expectProducers(producers, goneId, ['1']), ...settled(serverRows, goneId, ai, 'gone-start', ['gone-start']), ...afterDeletion(serverRows, goneId)] : ['no deleted AI'];
      run.check('a deleted AI has its kind 47 and no row after deletion', gone.length === 0, gone.join('; ') || 'ok');
      const hcRows = rowsOf(hcProducer);
      const home = homeId ? [
        ...expectProducers(producers, homeId, ['1', hcProducer || 'hc']),
        ...settled(serverRows, homeId, ai, 'home-start', ['home-start', 'home-return']),
        ...windowFailures(hcRows, homeId, [{ name: 'hc-held', from: 0, to: hcRows.length, count: 1, loadout: ai.get('home-start').loadout }]),
        ...claimWindowFailures(serverRows, homeId, sequence(ai, ['home-return'], serverRows)[0] || { name: 'home-return', at: 0, loadout: [] }),
      ] : ['no HC ownership AI'];
      run.check('an AI returned from the HC to the server gets one kind 47 after the claim', home.length === 0, home.join('; ') || 'ok');
      const flash = flashId ? deathOrder(serverRows, flashId) : ['no flash AI'];
      run.check('an AI killed at spawn has a kind 47 before its death and no loadout row after', flash.length === 0, flash.join('; ') || 'ok');
      const last = player[player.length - 1];
      const weapons = last ? armed(stripLoadout(last.loadout)) : {};
      const example = (playerRows.find(row => isSnapshot(row, playerId)) || { fields: [] }).fields.join('\t');
      fs.writeFileSync(path.join(ctx.out, 'capture-loadout-rows.json'), JSON.stringify({ runId, playerId, respawnId, homeId, goneId, flashId, playerProducer, hcProducer, loadoutIds, steps: [...steps.keys()], failures: playerFailures, paused, aiFailures, gone, home, flash, example, weapons }, null, 2));
    },
  },
};
