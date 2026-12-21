const fs = require('fs'), path = require('path');
const { afterShutdown } = require('../../tests/lifecycle/checks');
const { readReportedLifecycle, RESTART_SAVE } = require('../../tests/lifecycle/lifecycle-report');
const { Log } = require('./lib/logs');
const { RESTART_COMMAND } = require('../../tests/lifecycle/forbidden-lines');
const { terminalBody, terminalShape } = require('../../tests/persistence/terminal-body');

const LIFECYCLE = '\\[UKSF\\] \\((?:lifecycle|telemetry)\\) (?:INFO|WARNING|ERROR): ';
const line = text => new RegExp(LIFECYCLE + text);

const STORED_SHAPE = path.join(__dirname, 'fixtures', 'terminal-shape.json');

function lastIndex(text, pattern) {
  let at = -1;
  for (const match of text.matchAll(new RegExp(pattern.source, 'g'))) at = match.index;
  return at;
}

function common(run, ctx, body) {
  const shape = body && terminalShape(body);
  fs.writeFileSync(path.join(ctx.out, `${run.scenario.name}-shape.json`), JSON.stringify(shape, null, 2));
  const stored = fs.existsSync(STORED_SHAPE) ? JSON.parse(fs.readFileSync(STORED_SHAPE, 'utf8')) : null;
  const sameShape = !!stored && !!shape && ['session', 'data', 'object', 'player'].every(part => shape[part] === null || JSON.stringify(stored[part]) === JSON.stringify(shape[part]));
  run.check('terminal body session, object, player and data fields match the stored shape', sameShape, JSON.stringify(shape));
  run.check('terminal serializer field is the value captured before the mutation', !!body && body.data.lc_terminal === 'before-capture', body && JSON.stringify(body.data.lc_terminal));
  run.check('terminal body carries no post-capture mutation', !!body && !body.raw.includes('mutated-after-capture') && body.data.objects.length >= run.scenario.objects, body && `${body.data.objects.length} objects`);
  run.check('terminal body leaves out the late joiner', !!body && !('lateuid0000000001' in body.data.players), body && Object.keys(body.data.players).join(','));
  const playerRecord = body && body.data.players.storeduid00000001;
  run.check('terminal body keeps the stored record of a player who was not frozen, unchanged', !!playerRecord && playerRecord.position[0] === 3000.5, playerRecord && JSON.stringify(playerRecord.position));
  const text = run.logs.server.text();
  run.check('mutation lands after capture and before submission', text.includes('[LC-SAVE] mutated') && text.indexOf('[LC-SAVE] mutated') < lastIndex(text, /API persistence save: /));
  const profile = run.logs.server.lines(/\[LC-SAVE\] profile /).pop() || '';
  run.check('terminal profile keeps the stored record and carries no mutation or late joiner', /mutated=false late=false stored=true/.test(profile), profile);
}

const SCENARIOS = {
  'terminal-save': {
    description: 'Terminal save at the HTTP boundary: frozen player survives disconnect, late joiner absent, post-capture mutation ignored, shape matches the stored fixture',
    scenario: { objects: 5, headlessClients: 1, player: true, saveProxy: 'pass', terminalSave: true },
    async run(run, ctx) {
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 5 });
      const body = terminalBody(ctx.saveRequestFile);
      const text = run.logs.server.text();
      run.check('frozen player data is in the terminal body after the player disconnected', !!body && !!body.data.players[run.playerUid] && lastIndex(text, /\[LC\] playerDisconnected/) >= 0 && lastIndex(text, /\[LC\] playerDisconnected/) < lastIndex(text, /API persistence save: /), body && Object.keys(body.data.players).join(','));
      run.check('frozen player position is the captured one', !!body && !!body.data.players[run.playerUid] && body.data.players[run.playerUid].position[0] !== 1.5, body && JSON.stringify(body.data.players[run.playerUid] && body.data.players[run.playerUid].position));
      common(run, ctx, body);
    },
  },
  'stop-after-restart-save': {
    description: 'A website stop after the #restart save was submitted runs the shutdown drain: producers upload, the player is released, then #shutdown',
    scenario: { objects: 20, headlessClients: 1, player: true, saveProxy: 'hold-save' },
    async run(run, ctx) {
      await run.command('restart');
      const submitted = await run.logs.server.waitFor(/API persistence save: /, 200e3);
      for (let attempt = 0; attempt < 60 && ctx.saveProxy.heldSaves() === 0; attempt++) await new Promise(resolve => setTimeout(resolve, 1000));
      run.check('the restart save is submitted and held at the API boundary', !!submitted && ctx.saveProxy.heldSaves() === 1, `held ${ctx.saveProxy.heldSaves()}`);
      await run.stop();
      const accepted = await run.logs.server.waitFor(line('request shutdown '), 60e3);
      run.check('the shutdown upgrade is accepted while the restart save is outstanding', !!accepted, 'no shutdown request line');
      ctx.saveProxy.releaseSave();
      const reported = await readReportedLifecycle(ctx, RESTART_SAVE, 240e3);
      run.check('API row received the restart phases, the shutdown drain, and sealed producers', reported.ok, reported.detail);
      await afterShutdown(run, ctx, { boxes: 20 });
      const text = run.logs.server.text();
      const drains = [...text.matchAll(new RegExp(line('phase drain \\S+ (\\w+) ').source, 'g'))];
      run.check('a restart drain, then a shutdown drain after the save outcome', drains.length === 2 && drains[0][1] === 'restart' && drains[1][1] === 'shutdown' && drains[1].index > text.search(/Shutdown save outcome: delivered/), drains.map(match => match[0]).join(' | '));
      const shutdownDrainAt = drains.length === 2 ? drains[1].index : Infinity;
      const kickAt = text.search(line(`kick ${run.playerUid} `));
      const commandAt = text.search(line('command #shutdown '));
      run.check('the player is released by the shutdown drain before #shutdown', kickAt > shutdownDrainAt && commandAt > kickAt, `drain ${shutdownDrainAt}, kick ${kickAt}, command ${commandAt}`);
      const drainReport = text.slice(shutdownDrainAt).match(line('report telemetry drain (\\w+)'));
      run.check('the shutdown drain reports every producer done', !!drainReport && drainReport[1] === 'done', drainReport ? drainReport[0] : 'no telemetry drain report');
      const serverSeal = text.slice(text.search(line('seal upload upgrade producer 1'))).match(/seal done producer 1 status sealed (\w+) [^\r\n]*final \["[^"]+","[^"]+",\d+,"[a-f0-9]{64}"\]/);
      run.check('the server seal is upgraded to a matching upload receipt', text.search(line('seal upload upgrade producer 1')) >= 0 && !!serverSeal && serverSeal[1] === 'done', serverSeal ? serverSeal[0] : 'no upgraded server seal');
      const client = new Log('client', () => run.player.rpt).text();
      const clientUpgradeAt = client.search(/seal upload upgrade producer /);
      const clientSeal = clientUpgradeAt >= 0 ? client.slice(clientUpgradeAt).match(/seal done producer \S+ status sealed (\w+)/) : null;
      run.check('the player seal is upgraded to a matching upload receipt', !!clientSeal && clientSeal[1] === 'done', clientSeal ? clientSeal[0] : `upgrade at ${clientUpgradeAt}`);
      const requestAt = text.search(line('request shutdown '));
      for (const marker of [/Statistics collection stopped/, /shutdown OCAP export requested/]) {
        const hits = [...text.matchAll(new RegExp(marker.source, 'g'))];
        run.check(`server logs "${marker.source}" once, after the shutdown upgrade`, hits.length === 1 && hits[0].index > requestAt, `${hits.length} lines, request at ${requestAt}, line at ${hits.length ? hits[0].index : -1}`);
      }
      run.check('the player sees the shutdown notice once after the upgrade', (client.match(/shutdown notice shown/g) || []).length === 1, `${(client.match(/shutdown notice shown/g) || []).length} notices`);
      run.check('the mission is not restarted', !run.logs.server.has(RESTART_COMMAND), run.logs.server.lines(RESTART_COMMAND).join(' | '));
      run.check('one capture and one save', run.logs.server.lines(/Shutdown save capture started/).length === 1 && run.logs.server.lines(/Shutdown save outcome/).length === 1, run.logs.server.lines(/Shutdown save (?:capture started|outcome)/).join(' | '));
    },
  },
};

module.exports = SCENARIOS;
