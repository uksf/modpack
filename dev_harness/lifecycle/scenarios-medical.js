const { readRunSegments } = require('./lib/captured');
const { switchFailures } = require('./lib/marker-switch');
const { phasesFrom, medicalFailures, casesFrom, caseFailures, extraRefuelFailures, REFUEL_CASES } = require('./lib/medical-rows');
const { refuelProducerFailures } = require('./lib/refuel-steps');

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
        ...refuelProducerFailures(producers, clientId, phases, cases),
        ...caseFailures(server.rawRows, cases, REFUEL_CASES),
        ...extraRefuelFailures(server.rawRows, phases, cases),
      ];
      const fullStart = client.rawRows.findIndex(row => row.kind === 42 && row.fields[0] === 'refuel:full' && row.fields[1] === 'start');
      const fullStop = client.rawRows.findIndex(row => row.kind === 42 && row.fields[0] === 'refuel:full' && row.fields[1] === 'stop');
      const fullRows = client.rawRows.slice(fullStart + 1, Math.max(fullStop, 0)).filter(row => row.kind === 46).map(row => row.fields.join('|'));
      const fillSeconds = (run.logs.server.text().match(/\[LCMED\] \(capture\) INFO: fill full (\S+)/) || [])[1];
      run.note('full fill', `${fillSeconds} s, ${fullRows.length} kind 46 rows: ${fullRows.join(', ')}`);
      run.check('treatment, CPR flag, partial refuel and tank fill in the enabled phases, none while off, and each refuel case', failures.length === 0, failures.join('; '));
      const gaps = switchFailures([server], ['1'], '1', undefined, ['medical', 'logistics']);
      run.check('medical and logistics switch off then on once', gaps.length === 0, gaps.join('; '));
    },
  },
};
