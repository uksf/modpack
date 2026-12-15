const fs = require('fs');
const path = require('path');
const { Log } = require('./lib/logs');

module.exports = {
  'player-token': {
    description: 'Player admission persists its upload token off the game thread',
    scenario: { player: true, headlessClients: 0, tokenProbe: true },
    async run(run) {
      const client = new Log('client', () => run.player.rpt);
      const stored = await client.waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 180e3);
      run.check('player token reaches stored', !!stored, stored ? stored[0] : 'no stored state in client RPT');
      if (stored) {
        const file = path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry', stored[1], stored[2], 'upload.token');
        const exists = fs.existsSync(file) && fs.statSync(file).size > 0;
        run.check('stored token exists in the player spool', exists, exists ? file : `missing or empty ${file}`);
      }
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
    },
  },
};
