const { readRunSegments } = require('./lib/captured');
const { switchFailures } = require('./lib/marker-switch');
const { phasesFrom, medicalFailures, casesFrom, caseFailures, extraRefuelFailures, clientRefuelFailures, REFUEL_CASES } = require('./lib/medical-rows');

module.exports = {
  'capture-medical': {
    description: 'ACE treatment, successful and failed CPR, a partial refuel and a tank fill are written while their areas are on and stop while they are off',
    scenario: { world: 'Altis', headlessClients: 0, player: true, captureMedical: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCMED\] \(capture\) INFO: done/, 420e3);
      run.check('medical and refuel sequence finished', !!done, 'no done line');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
      const runId = (run.logs.server.text().match(/\[LCMED\] \(capture\) INFO: run (\S+)/) || [])[1];
      run.check('capture run id logged', !!runId, 'no run line');
      if (!runId) return;
      const clientId = (run.logs.server.text().match(/\[LCMED\] \(capture\) INFO: client (\d+)/) || [])[1];
      const producers = readRunSegments(run, ctx, runId);
      const server = producers.find(producer => producer.producerId === '1');
      const client = producers.find(producer => producer.producerId === clientId);
      run.check('server producer captured', !!server, 'no producer 1 segments');
      run.check('client producer captured', !!client, `no producer ${clientId || 'missing'}`);
      if (!server || !client) return;
      const phases = phasesFrom(run.logs.server.lines(/\[LCMED\] \(capture\) INFO: phase /));
      const cases = casesFrom(run.logs.server.lines(/\[LCMED\] \(capture\) INFO: case /));
      const failures = [
        ...medicalFailures(server.rawRows, phases, ['before', 'full', 'failed', 'during', 'after'], { refuel: false }),
        ...clientRefuelFailures(client.rawRows, phases, cases, server.rawRows),
        ...caseFailures(server.rawRows, cases, REFUEL_CASES),
        ...extraRefuelFailures(server.rawRows, phases, cases),
        ...extraRefuelFailures(client.rawRows, phases, cases),
      ];
      run.check('treatment, CPR flag, partial refuel and tank fill in the enabled phases, none while off, and each refuel case', failures.length === 0, failures.join('; '));
      const gaps = switchFailures([server], ['1'], '1', undefined, ['medical', 'logistics']);
      run.check('medical and logistics switch off then on once', gaps.length === 0, gaps.join('; '));
    },
  },
};
