const { panelResults, panelFailures } = require('../../tests/capture/cost-panel');

module.exports = {
  'capture-panel': {
    description: 'A curator reads producer costs and switches an area from the Zeus panel; others cannot',
    scenario: { world: 'Altis', headlessClients: 1, player: true, capturePanel: true },
    async run(run) {
      const signal = await run.logs.server.waitFor(/\[LCCOSTS\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/, 400e3);
      run.check('three producers active', !!signal?.[1], signal?.[0] ?? 'no panel result');
      run.check('curator assigned', /curator assigned true/.test(run.logs.server.text()), 'curator was not assigned');
      if (signal?.[1]) {
        const failures = panelFailures(panelResults(run.logs.server.text().split(/\r?\n/)), JSON.parse(signal[2]));
        run.check('curator request, panel values, switch button and close', failures.length === 0, failures.join('; '));
      }
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
    },
  },
};
