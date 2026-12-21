const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');
const { afterShutdown } = require('../../tests/lifecycle/checks');
const { pauseFailures, startedOffFailures, pauseAreaFailures, projectileFailures } = require('../../tests/capture/capture-off');

const RESULT = /\[LCOFF\] \(capture\) INFO: (?:offstart|done|fail) /;
const PROJECTILE = /\[LCOFF\] \(capture\) INFO: projectile (\[.*\])\s*$/m;

function sealLine(text) {
  return (text.match(/seal done producer \S+ status \S+ \S+/g) ?? []).pop() ?? 'no seal line';
}

async function stopWhileOff(run, ctx) {
  await run.stop();
  await afterShutdown(run, ctx, { boxes: 0 });
  const serverSeal = sealLine(run.logs.server.text());
  run.check('server seals and uploads while off', /status sealed done/.test(serverSeal), serverSeal);
  for (const hc of run.logs.hcs) {
    const hcSeal = sealLine(hc.text());
    run.check(`${hc.name} seals while off`, /status sealed done/.test(hcSeal), hcSeal);
  }
  const clientSeal = run.player?.rpt && fs.existsSync(run.player.rpt) ? sealLine(fs.readFileSync(run.player.rpt, 'latin1')) : 'no client rpt';
  run.check('player client seals and uploads while off', /status sealed done/.test(clientSeal), clientSeal);
}

function settingLines(text) {
  return text.split(/\r?\n/).filter(line => /capture paused|capture resumed|Error params|Type Bool, expected Array/.test(line));
}

function settingEvidence(run) {
  const parts = [];
  let all = '';
  const take = (name, text) => {
    all += text;
    const lines = settingLines(text);
    parts.push(`${name}: ${lines.join(' || ') || 'none'}`);
  };
  const server = run.logs.server.text();
  take('server', server);
  for (const hc of run.logs.hcs) take(hc.name, hc.text());
  const player = run.player?.rpt && fs.existsSync(run.player.rpt) ? fs.readFileSync(run.player.rpt, 'latin1') : '';
  take('player', player);
  return { parts, all, server };
}

function keepReports(run, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const copy = (name, file) => {
    if (file && fs.existsSync(file)) fs.copyFileSync(file, path.join(dir, `${name}.rpt`));
  };
  run.logs.server.text();
  copy('server', run.logs.server.file);
  for (const hc of run.logs.hcs) {
    hc.text();
    copy(hc.name, hc.file);
  }
  copy('player', run.player?.rpt);
}

function checkStartedOff(run, ctx, line, label) {
  const started = line?.match(/offstart (\S+) (\[[0-9, ]+\])/);
  run.check(`${label} starts with capture off`, !!started, line ?? 'no result');
  if (!started) return;
  const failures = startedOffFailures(readRunSegments(run, ctx, started[1]), JSON.parse(started[2]).map(String));
  run.check(`${label} records only the off state on every producer`, failures.length === 0, failures.join('; '));
}

module.exports = {
  'capture-off': {
    description: 'The capture setting pauses and resumes every producer, records area changes made during the pause, stays off across a restart, and a stop while off still saves and seals',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureOff: true, offRestartMembers: 2 },
    async run(run, ctx) {
      const live = await run.logs.server.waitFor(/\[LCOFF\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/, 360e3);
      run.check('three producers paused, resumed and paused again', !!live?.[1], live?.[0] ?? 'no live result');
      if (!live?.[1]) return;
      await run.command('restart');
      run.check('mission ended for restart', !!await run.logs.server.waitFor(/\[LC\] MPEnded server /, 200e3));
      await run.player.relaunch();
      const results = await run.logs.server.waitForCount(RESULT, 2, 420e3);
      await stopWhileOff(run, ctx);
      const producers = readRunSegments(run, ctx, live[1]);
      const ids = JSON.parse(live[2]).map(String);
      const failures = pauseFailures(producers, ids);
      run.check('no capture rows while off, entities claimed again after on, on every producer', failures.length === 0, failures.join('; '));
      const areaFailures = pauseAreaFailures(producers, ids);
      run.check('area changes during the pause match the area state, with no repeat for an area that stayed off', areaFailures.length === 0, areaFailures.join('; '));
      const projectile = PROJECTILE.exec(run.logs.server.text());
      const projectileValues = projectile ? JSON.parse(projectile[1]) : null;
      const projectileErrors = projectileValues ? projectileFailures(projectileValues) : [];
      run.check('projectile handlers and submunition tear down during pause', !!projectileValues && projectileErrors.length === 0, projectileValues ? projectileErrors.join('; ') : 'no projectile line');
      const evidence = settingEvidence(run);
      fs.mkdirSync(path.join(ctx.out, 'rpt-evidence'), { recursive: true });
      fs.writeFileSync(path.join(ctx.out, 'rpt-evidence', 'setting-lines.txt'), evidence.parts.join('\n'));
      keepReports(run, path.join(ctx.out, 'rpt-evidence'));
      run.check('setting script pauses and resumes without a params error', /capture paused/.test(evidence.server) && /capture resumed/.test(evidence.server) && !/Error params|Type Bool, expected Array/.test(evidence.all), evidence.parts.join(' ; '));
      checkStartedOff(run, ctx, results?.[1], 'restarted mission with the server and the rejoined player');
    },
  },
  'capture-off-start': {
    description: 'A mission that starts with the capture setting off records only the off state on the server, an HC and a player, and a stop still saves and seals',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureOff: true, captureStartOff: true },
    async run(run, ctx) {
      const results = await run.logs.server.waitForCount(RESULT, 1, 300e3);
      await stopWhileOff(run, ctx);
      checkStartedOff(run, ctx, results?.[0], 'mission');
    },
  },
};
