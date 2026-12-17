const { readRunSegments } = require('./lib/captured');
const { switchFailures } = require('./lib/marker-switch');
const { phasesFrom, medicalFailures } = require('./lib/medical-rows');

module.exports = {
  'capture-medical': {
    description: 'ACE treatment, CPR and refuel rows are written while their areas are on and stop while they are off',
    scenario: { world: 'Altis', headlessClients: 0, player: false, captureMedical: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCMED\] \(capture\) INFO: done/, 300e3);
      run.check('medical and refuel sequence finished', !!done, 'no done line');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
      const runId = (run.logs.server.text().match(/\[LCMED\] \(capture\) INFO: run (\S+)/) || [])[1];
      run.check('capture run id logged', !!runId, 'no run line');
      if (!runId) return;
      const server = readRunSegments(run, ctx, runId).find(producer => producer.producerId === '1');
      run.check('server producer captured', !!server, 'no producer 1 segments');
      if (!server) return;
      const phases = phasesFrom(run.logs.server.lines(/\[LCMED\] \(capture\) INFO: phase /));
      const failures = medicalFailures(server.rawRows, phases);
      run.check('treatment, CPR result and refuel rows with their fields in both enabled phases, none while off', failures.length === 0, failures.join('; '));
      const gaps = switchFailures([server], ['1'], '1', undefined, ['medical', 'logistics']);
      run.check('medical and logistics switch off then on once', gaps.length === 0, gaps.join('; '));
    },
  },
};
