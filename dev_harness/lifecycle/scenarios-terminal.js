const fs = require('fs'), path = require('path');
const { afterShutdown } = require('./lib/checks');
const { terminalBody, terminalShape } = require('./lib/terminal-body');

const MAIN_SHAPE = path.join(__dirname, 'fixtures', 'terminal-shape-main.json');

function lastIndex(text, pattern) {
  let at = -1;
  for (const match of text.matchAll(new RegExp(pattern.source, 'g'))) at = match.index;
  return at;
}

function common(run, ctx, body) {
  const shape = body && terminalShape(body);
  fs.writeFileSync(path.join(ctx.out, `${run.scenario.name}-shape.json`), JSON.stringify(shape, null, 2));
  const main = fs.existsSync(MAIN_SHAPE) ? JSON.parse(fs.readFileSync(MAIN_SHAPE, 'utf8')) : null;
  const sameAsMain = !!main && !!shape && ['session', 'data', 'object', 'player'].every(part => shape[part] === null || JSON.stringify(main[part]) === JSON.stringify(shape[part]));
  run.check('terminal body session, object, player and data fields match main', sameAsMain, JSON.stringify(shape));
  run.check('terminal serializer field is the value captured before the mutation', !!body && body.data.lc_terminal === 'before-capture', body && JSON.stringify(body.data.lc_terminal));
  run.check('terminal body carries no post-capture mutation', !!body && !body.raw.includes('mutated-after-capture') && body.data.objects.length >= run.scenario.objects, body && `${body.data.objects.length} objects`);
  run.check('terminal body leaves out the late joiner and the unfrozen stored player', !!body && !('lateuid0000000001' in body.data.players) && !('storeduid00000001' in body.data.players), body && Object.keys(body.data.players).join(','));
  const text = run.logs.server.text();
  run.check('mutation lands after capture and before submission', text.includes('[LC-SAVE] mutated') && text.indexOf('[LC-SAVE] mutated') < lastIndex(text, /API persistence save: /));
  const profile = run.logs.server.lines(/\[LC-SAVE\] profile /).pop() || '';
  run.check('terminal profile carries no mutation and no late joiner', /mutated=false late=false stored=false/.test(profile), profile);
}

const SCENARIOS = {
  'terminal-save': {
    description: 'Terminal save at the HTTP boundary: frozen player survives disconnect, late joiner absent, post-capture mutation ignored, shape matches main',
    scenario: { objects: 5, headlessClients: 1, player: true, saveProxy: 'pass', f4save: true },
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
  'terminal-save-empty': {
    description: 'Terminal save at the HTTP boundary with no player in the frozen roster: the body keeps an empty player set',
    scenario: { objects: 5, headlessClients: 1, player: false, saveProxy: 'pass', f4save: true },
    async run(run, ctx) {
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 5, player: false });
      const body = terminalBody(ctx.saveRequestFile);
      run.check('empty frozen roster stays empty in the terminal body', !!body && Object.keys(body.data.players).length === 0, body && JSON.stringify(Object.keys(body.data.players)));
      common(run, ctx, body);
    },
  },
};

module.exports = { SCENARIOS };
