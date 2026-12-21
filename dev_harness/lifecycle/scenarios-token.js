const path = require('path');
const { storedCredential } = require('../../tests/admission/stored-credential');

module.exports = {
  'player-token': {
    description: 'Player admission persists its upload token off the game thread',
    scenario: { player: true, headlessClients: 0, tokenProbe: true },
    async run(run) {
      const client = run.logs.client;
      const stored = await client.waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 180e3);
      run.check('player token reaches stored', !!stored, stored ? stored[0] : 'no stored state in client RPT');
      if (stored) {
        const credential = storedCredential(path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry', stored[1], stored[2]));
        run.check('stored credential exists in the player spool', credential.ok, credential.detail);
      }
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
    },
  },
};
