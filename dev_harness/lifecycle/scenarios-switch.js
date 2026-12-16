const { readRunSegments } = require('./lib/captured');
const { markerSwitchFailures } = require('./lib/marker-switch');

module.exports = {
  'capture-switch': {
    description: 'Marker recording pauses and resumes while every producer keeps recording positions',
    scenario: { world: 'Altis', headlessClients: 1, player: true, captureSwitch: true },
    async run(run, ctx) {
      const signal = await run.logs.server.waitFor(/\[LCSWITCH\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/, 260e3);
      run.check('three producers active and all core switches refused', !!signal?.[1], signal?.[0] ?? 'no switch result');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
      if (!signal?.[1]) return;
      const ids = JSON.parse(signal[2]).map(String);
      run.check('three distinct producers', new Set(ids).size === 3, ids.join(','));
      const failures = markerSwitchFailures(readRunSegments(run, ctx, signal[1]), ids, '1', 42);
      run.check('marker gap and continuous positions on every producer', failures.length === 0, failures.join('; '));
    },
  },
};
