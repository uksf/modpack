const { readRunSegments } = require('../../tests/capture/captured');
const { switchFailures } = require('../../tests/capture/marker-switch');

module.exports = {
  'capture-switch-rejoin': {
    description: 'A returning player starts capture with the current optional capture gaps',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureSwitch: true, switchRejoin: true },
    async run(run, ctx) {
      const gap = await run.logs.server.waitFor(/\[LCSWITCH\] \(capture\) INFO: (?:rejoin while disabled|fail [^\r\n]*)/, 220e3);
      if (!gap?.[0].endsWith('rejoin while disabled')) throw new Error(gap?.[0] ?? 'no capture gap to rejoin');
      await run.player.relaunch();
      await module.exports['capture-switch'].run(run, ctx);
    },
  },
  'capture-switch': {
    description: 'Optional capture pauses and resumes while every producer keeps recording positions',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureSwitch: true },
    async run(run, ctx) {
      const signal = await run.logs.server.waitFor(/\[LCSWITCH\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/, 260e3);
      run.check('three producers active and all core switches refused', !!signal?.[1], signal?.[0] ?? 'no switch result');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
      if (!signal?.[1]) return;
      const ids = JSON.parse(signal[2]).map(String);
      run.check('three distinct producers', new Set(ids).size === 3, ids.join(','));
      const producers = readRunSegments(run, ctx, signal[1]);
      let lateId;
      if (run.scenario.switchRejoin) {
        const joins = producers.find(p => p.producerId === '1')?.rawRows
          .filter(row => row.kind === 26 && row.fields[2] === run.playerUid).map(row => row.fields[0]) ?? [];
        lateId = joins[1];
        run.check('only the replacement player producer remains active', joins.length === 2 && !ids.includes(joins[0]) && ids.includes(lateId), JSON.stringify(joins));
      }
      const failures = switchFailures(producers, ids, '1', lateId);
      run.check('optional capture gaps and continuous positions on every producer', failures.length === 0, failures.join('; '));
    },
  },
};
