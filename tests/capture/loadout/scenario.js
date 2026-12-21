const { start, waitServer, stopAndRead, apply } = require('../session');
const { producersFor } = require('../evidence');
const { captureLoadout } = require('../loadout-proof');

module.exports = async function scenario(run) {
  const cursors = await start(run, 'captureloadout', ['server', 'hc:1', 'player']);
  await waitServer(run, /\[LCLOADOUT\] (done|fail respawn)/, cursors.server, 420e3, 'loadout completion');
  const { text } = await stopAndRead(run, '');
  apply(run, 'capture-loadout', captureLoadout(text, runId => producersFor(text, runId)));
};
