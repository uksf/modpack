const fs = require('fs');
const path = require('path');
const { parseSqf } = require('./lib/sqf');
const { readRunSegments } = require('./lib/captured');
const { matchSteps, offWindowFailures, aiFailures, armed, wireLine } = require('./lib/loadout-rows');

function stepsFrom(text) {
  const steps = [];
  const pattern = /\[LCLOADOUT\] \(capture\) INFO: step (\S+) (\S+) (\[.*\])\s*$/gm;
  let match = pattern.exec(text);
  while (match) {
    if (['spawn', 'weapon', 'magazine', 'headgear'].includes(match[1])) {
      steps.push({ name: match[1], id: match[2], loadout: parseSqf(match[3]) });
    }
    match = pattern.exec(text);
  }
  return steps;
}

module.exports = {
  'capture-loadout': {
    description: 'Player loadout snapshots and slot deltas, and one AI snapshot, while the loadouts area is on',
    scenario: { world: 'Altis', headlessClients: 0, player: true, captureLoadout: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCLOADOUT\] \(capture\) INFO: done/, 300e3);
      run.check('loadout mission finished', !!done, done ? done[0] : 'no completion line');
      if (!done) return;
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server still running after drain');
      const text = run.logs.server.text();
      const runId = (text.match(/\[LCLOADOUT\] run ([a-f0-9-]+)/i) || [])[1];
      const aiId = (text.match(/\[LCLOADOUT\] \(capture\) INFO: ai (\S+)/) || [])[1];
      const steps = stepsFrom(text);
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      const names = steps.map(step => step.name).join(',');
      run.check('spawn, weapon, magazine and headgear loadouts were logged', names === 'spawn,weapon,magazine,headgear', names || 'none');
      const playerId = steps[0] && steps[0].id;
      const owner = producers.find(producer => producer.rawRows.some(row => row.kind === 47 && row.fields[0] === playerId));
      const matched = steps.length === 4 && owner ? matchSteps(owner.rawRows, steps) : { failures: ['player rows missing'], state: [] };
      run.check('player kind 47 and kind 48 rows rebuild getUnitLoadout minus ammo, and each delta has only the changed slots', matched.failures.length === 0, matched.failures.join('; ') || 'ok');
      const weapons = armed(matched.state);
      run.check('the rebuilt player rows show a primary, launcher or handgun', !!(weapons.primary || weapons.launcher || weapons.handgun), JSON.stringify(weapons));
      const paused = offWindowFailures(producers);
      run.check('no kind 47 or 48 while loadouts is off', paused.length === 0, paused.join('; ') || 'ok');
      const server = producers.find(producer => producer.rawRows.some(row => row.kind === 47 && row.fields[0] === aiId)) || producers.find(producer => producer.producerId === '1');
      const serverRows = server ? server.rawRows : [];
      const on = serverRows.findIndex(row => row.kind === 42 && row.fields[0] === 'loadouts' && row.fields[1] === '1');
      const ai = aiId && server ? aiFailures(serverRows, aiId, on) : [`ai id ${aiId || 'missing'} on ${server ? server.producerId : 'no producer'}`];
      run.check('the AI unit has one kind 47 after loadouts returns and no kind 48', ai.length === 0, ai.join('; ') || 'ok');
      const sample47 = (owner && owner.rawRows.find(row => row.kind === 47 && row.fields[0] === playerId)) || { fields: [] };
      const sample48 = (owner && owner.rawRows.find(row => row.kind === 48 && row.fields[0] === playerId)) || { fields: [] };
      const examples = {
        kind47: wireLine(47, sample47.fields),
        kind48: wireLine(48, sample48.fields),
      };
      fs.writeFileSync(path.join(ctx.out, 'capture-loadout-rows.json'), JSON.stringify({ runId, playerId, aiId, steps: steps.map(step => step.name), failures: matched.failures, paused, ai, examples, weapons }, null, 2));
    },
  },
};
