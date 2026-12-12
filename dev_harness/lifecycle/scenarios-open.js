const fs = require('fs'), path = require('path');
const { isRunning } = require('./lib/arma');

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitLog(log, pattern, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const hit = log.has(pattern);
    if (hit) return log.lines(pattern);
    await sleep(1000);
  }
  return null;
}

const SCENARIOS = {
  'open-live': {
    description: 'Player and HC shutdown: no seal on the old event, seal on drain, one player kick, HC stays, bare 2xx is unconfirmed',
    scenario: { objects: 5, headlessClients: 1, player: true, sealProbe: true },
    async run(run, ctx) {
      const cleared = await run.logs.server.waitFor(/\[LC-OPEN\] old-event-clear/, 180e3);
      run.check('old shutdown event window closed', !!cleared);
      const serverBefore = run.logs.server.text().split('[LC-OPEN] old-event-clear')[0];
      const clientBefore = run.player && run.player.rpt ? fs.readFileSync(run.player.rpt, 'latin1') : '';
      run.check('no seal on the old shutdown event', !/seal begin/.test(serverBefore) && !/seal begin/.test(clientBefore));
      await run.stop();
      const drain = await run.logs.server.waitFor(/\[LC\] phase drain \S+ shutdown 45 30/, 120e3);
      run.check('drain waits for participants up to 45 s', !!drain, drain && drain[0]);
      const sealed = await waitLog(run.logs.server, /\[UKSF telemetry\] seal begin/, 60e3);
      const clientAfter = run.player && run.player.rpt ? fs.readFileSync(run.player.rpt, 'latin1') : '';
      if (run.player && run.player.rpt) fs.copyFileSync(run.player.rpt, path.join(ctx.out, 'client.rpt'));
      run.check('seal starts on phase drain', !!sealed && /seal begin/.test(clientAfter));
      const ready = await run.logs.server.waitFor(/\[LC\] playerReady telemetry (\S+)/, 90e3);
      run.check('matching receipt sends playerReady', !!ready, ready && ready[1]);
      const kicks = await waitLog(run.logs.server, /\[LC\] kick /, 90e3);
      const kickLines = kicks || [];
      run.check('player kicked once', kickLines.length === 1, kickLines.join(' | '));
      const hcPids = run.headlessClientPids();
      run.check('HC not kicked', hcPids.some(isRunning), hcPids.join(','));
      const stopping = await run.logs.server.waitFor(/\[LC\] event shutdown_stopping (\S+)/, 180e3);
      run.check('bare 2xx leaves saveOutcome unconfirmed', stopping && stopping[1] === 'unconfirmed', stopping && stopping[1]);
      const shutdown = await run.logs.server.waitFor(/\[LC\] command #shutdown/, 60e3);
      run.check('save then #shutdown', !!shutdown);
    },
  },
};

module.exports = { SCENARIOS };
