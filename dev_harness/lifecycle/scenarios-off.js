const fs = require('fs');
const { readRunSegments } = require('./lib/captured');
const { afterShutdown } = require('./lib/checks');
const { pauseFailures, startedOffFailures } = require('./lib/capture-off');

function sealLine(text) {
  return (text.match(/seal done producer \S+ status \S+ \S+/g) ?? []).pop() ?? 'no seal line';
}

module.exports = {
  'capture-off': {
    description: 'The capture setting pauses and resumes every producer, stays off across a restart, and a stop while off still saves and seals',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureOff: true },
    async run(run, ctx) {
      const live = await run.logs.server.waitFor(/\[LCOFF\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/, 300e3);
      run.check('three producers paused, resumed and paused again', !!live?.[1], live?.[0] ?? 'no live result');
      if (!live?.[1]) return;
      const ids = JSON.parse(live[2]).map(String);
      await run.command('restart');
      run.check('mission ended for restart', !!await run.logs.server.waitFor(/\[LC\] MPEnded server /, 200e3));
      await run.player.relaunch();
      const results = await run.logs.server.waitForCount(/\[LCOFF\] \(capture\) INFO: (?:offstart|done|fail) /, 2, 420e3);
      const started = results?.[1].match(/offstart (\S+) (\[[0-9, ]+\])/);
      run.check('restarted mission starts with capture off', !!started, results?.[1] ?? 'no restarted mission result');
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
      const liveFailures = pauseFailures(readRunSegments(run, ctx, live[1]), ids);
      run.check('no capture rows while off, entities claimed again after on, on every producer', liveFailures.length === 0, liveFailures.join('; '));
      if (!started) return;
      const restartedIds = JSON.parse(started[2]).map(String);
      const restartedFailures = startedOffFailures(readRunSegments(run, ctx, started[1]), restartedIds);
      run.check('a mission started off records only the off state on every producer', restartedFailures.length === 0, restartedFailures.join('; '));
    },
  },
};
