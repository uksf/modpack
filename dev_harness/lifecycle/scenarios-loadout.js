const fs = require('fs');
const path = require('path');
const { parseSqf } = require('./lib/sqf');
const { stampValue } = require('./lib/spool');
const { readRunSegments } = require('./lib/captured');
const { replay, snapshotAfter, deathOrder, expectProducers, offWindowFailures, afterDeletion, classRowFailures, armed, wireLine, cutAt } = require('./lib/loadout-rows');

const PLAYER_STEPS = ['spawn', 'weapon', 'magazine', 'headgear', 'headgear-back', 'goggles', 'backpack', 'holster', 'unpack', 'back-on'];
const SNAPSHOT_STEPS = new Set(['spawn', 'back-on', 'respawn']);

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
    kind: SNAPSHOT_STEPS.has(step.name) || step.name.endsWith('-start') || step.name.endsWith('-on') || step.name.endsWith('-return') ? 47 : 48,
  }));
}

module.exports = {
  'capture-loadout': {
    description: 'Player and AI loadouts are logged once settled and rebuilt from the rows up to that stamp. An AI killed at spawn already has its snapshot, and a spare pair of goggles in cargo is kind 25.',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureLoadout: true, respawnOnStart: 1, respawnDelay: 3 },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCLOADOUT\] done/, 420e3);
      run.check('loadout mission finished', !!done, done ? done[0] : 'no completion line');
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
      run.check('every player checkpoint was logged', player.length === PLAYER_STEPS.length && steps.has('respawn'), [...steps.keys()].join(',') || 'none');
      const playerId = player[0] && player[0].id;
      const respawnId = steps.has('respawn') ? steps.get('respawn').id : '';
      run.check('the respawned player has a new net id', !!respawnId && respawnId !== playerId, `${playerId} -> ${respawnId}`);
      const owners = producers.filter(producer => producer.rawRows.some(row => (row.kind === 47 || row.kind === 48) && row.fields[0] === playerId)).map(producer => producer.producerId);
      const loadoutIds = [...new Set(producers.flatMap(producer => (producer.rawRows || []).filter(row => row.kind === 47 || row.kind === 48).map(row => `${producer.producerId}:${JSON.stringify(row.fields[0])}`)))].slice(0, 24);
      const producerSummary = producers.map(producer => `${producer.producerId}:${(producer.rawRows || []).filter(row => row.kind === 47 || row.kind === 48).length}`).join(',');
      const playerProducer = owners.length === 1 && owners[0] !== '1' ? owners[0] : '';
      run.check('the player rows come from one client producer', !!playerProducer, `${JSON.stringify(owners)} producers ${producerSummary || 'none'} ids ${loadoutIds.join(' ') || 'none'}`);
      const rowsOf = id => (producers.find(producer => producer.producerId === id) || { rawRows: [] }).rawRows;
      const playerRows = rowsOf(playerProducer);
      const matched = replay(playerRows, playerId, sequence(steps, PLAYER_STEPS, playerRows));
      run.check('player rows rebuild the logged loadout at every checkpoint', matched.failures.length === 0, matched.failures.join('; ') || 'ok');
      const respawned = respawnId ? replay(playerRows, respawnId, sequence(steps, ['respawn'], playerRows)) : { failures: ['no respawn checkpoint'] };
      run.check('the respawned player rebuilds the logged loadout', respawned.failures.length === 0, respawned.failures.join('; ') || 'ok');
      const glasses = classRowFailures(playerRows, 'G_Bandanna_blk', 'CfgGlasses');
      run.check('G_Bandanna_blk has one kind 25 rooted in CfgGlasses', glasses.length === 0, glasses.join('; ') || 'ok');
      const cargoCount = playerRows.some(row => (row.kind === 47 || row.kind === 48) && row.fields.some(field => String(field).includes('G_Bandanna_khk*1')));
      const cargoGlasses = [...classRowFailures(playerRows, 'G_Bandanna_khk', 'CfgGlasses'), ...(cargoCount ? [] : ['G_Bandanna_khk*1 missing from cargo'])];
      run.check('a spare G_Bandanna_khk in the backpack is kind 25 from CfgGlasses with count 1', cargoGlasses.length === 0, cargoGlasses.join('; ') || 'ok');
      const homeId = ai.has('home-start') ? ai.get('home-start').id : '';
      const homeOwners = producers.filter(producer => producer.rawRows.some(row => row.kind === 47 && row.fields[0] === homeId)).map(producer => producer.producerId);
      const hcProducer = homeOwners.find(id => id !== '1' && id !== playerProducer) || '';
      const paused = offWindowFailures(producers, ['1', playerProducer, hcProducer].filter(Boolean));
      run.check('server, HC and client each record loadouts off then on with no kind 47 or 48 between', paused.length === 0 && !!hcProducer, paused.join('; ') || (hcProducer ? 'ok' : 'no HC producer'));
      const aiFailures = [];
      const serverRows = rowsOf('1');
      const onMarker = row => row.kind === 42 && row.fields[0] === 'loadouts' && String(row.fields[1]) === '1';
      const aiCase = (id, rows, names) => aiFailures.push(...replay(rows, id, sequence(ai, names, rows)).failures);
      if (ai.has('kept-start')) {
        const keptId = ai.get('kept-start').id;
        aiFailures.push(...expectProducers(producers, keptId, ['1']));
        aiCase(keptId, serverRows, ['kept-start', 'kept-on']);
        aiFailures.push(...snapshotAfter(serverRows, keptId, onMarker, 'on'));
      } else aiFailures.push('no kept AI checkpoint');
      if (ai.has('new-on')) {
        const newId = ai.get('new-on').id;
        aiFailures.push(...expectProducers(producers, newId, ['1']));
        aiCase(newId, serverRows, ['new-on']);
        aiFailures.push(...snapshotAfter(serverRows, newId, onMarker, 'on'));
      } else aiFailures.push('no AI created while off');
      run.check('an AI changed while off and an AI created while off each get a current kind 47 after loadouts returns, and no kind 48', aiFailures.length === 0, aiFailures.join('; ') || 'ok');
      const gone = goneId ? [...expectProducers(producers, goneId, ['1']), ...replay(serverRows, goneId, sequence(ai, ['gone-start'], serverRows)).failures, ...afterDeletion(serverRows, goneId)] : ['no deleted AI'];
      run.check('a deleted AI has its kind 47 and no row after deletion', gone.length === 0, gone.join('; ') || 'ok');
      const home = homeId ? [
        ...expectProducers(producers, homeId, ['1', hcProducer || 'hc']),
        ...replay(serverRows, homeId, sequence(ai, ['home-start', 'home-return'], serverRows)).failures,
        ...replay(rowsOf(hcProducer), homeId, [{ name: 'hc-held', kind: 47, loadout: ai.get('home-start').loadout, at: rowsOf(hcProducer).length }]).failures,
        ...snapshotAfter(serverRows, homeId, row => row.kind === 12 && row.fields[0] === homeId, 'claim'),
      ] : ['no HC ownership AI'];
      run.check('an AI returned from the HC to the server gets a current kind 47 after the claim, and no kind 48 anywhere', home.length === 0, home.join('; ') || 'ok');
      const flash = flashId ? deathOrder(serverRows, flashId) : ['no flash AI'];
      run.check('an AI killed at spawn has a kind 47 before its death and no loadout row after', flash.length === 0, flash.join('; ') || 'ok');
      const weapons = armed(matched.state);
      const sample47 = playerRows.find(row => row.kind === 47 && row.fields[0] === playerId) || { fields: [] };
      const sample48 = playerRows.find(row => row.kind === 48 && row.fields[0] === playerId) || { fields: [] };
      const examples = { kind47: wireLine(47, sample47.fields), kind48: wireLine(48, sample48.fields) };
      fs.writeFileSync(path.join(ctx.out, 'capture-loadout-rows.json'), JSON.stringify({ runId, playerId, respawnId, homeId, goneId, flashId, playerProducer, hcProducer, loadoutIds, steps: [...steps.keys()], failures: matched.failures, paused, aiFailures, gone, home, flash, examples, weapons }, null, 2));
    },
  },
};
