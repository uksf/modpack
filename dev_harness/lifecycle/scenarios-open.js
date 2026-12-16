const fs = require('fs'), path = require('path');
const { isRunning } = require('./lib/arma');
const { oldEventWindow, sealResults } = require('./lib/open-checks');
const { Log } = require('./lib/logs');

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

function receipt(ctx) {
  try { return fs.readFileSync(ctx.saveReceiptFile, 'utf8').trim().split('\n').filter(Boolean).pop(); } catch { return ''; }
}

async function openLive(run, ctx, outcome) {
  await run.logs.server.waitFor(/\[LC-OPEN\] old-event-clear/, 180e3);
  const clientBefore = run.player && run.player.rpt ? fs.readFileSync(run.player.rpt, 'latin1') : '';
  const window = oldEventWindow(run.logs.server.text(), clientBefore);
  run.check('old shutdown event window closed', window.closed);
  run.check('no seal on the old shutdown event', window.noSeal);
  await run.stop();
  const drain = await run.logs.server.waitFor(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain \S+ shutdown 45 30/, 120e3);
  run.check('drain waits for participants up to 45 s', !!drain, drain && drain[0]);
  const sealed = await waitLog(run.logs.server, /\[UKSF\] \(telemetry\) (?:INFO|WARNING|ERROR): seal begin/, 60e3);
  const client = new Log('client', () => run.player?.rpt);
  const clientSeal = await client.waitFor(/seal begin/, 60e3);
  if (run.player && run.player.rpt) fs.copyFileSync(run.player.rpt, path.join(ctx.out, 'client.rpt'));
  run.check('seal starts on phase drain', !!sealed && !!clientSeal);
  const kicks = await waitLog(run.logs.server, /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): kick /, 90e3);
  const kickLines = kicks || [];
  run.check('player kicked once', kickLines.length === 1, kickLines.join(' | '));
  const hcPids = run.headlessClientPids();
  run.check('HC not kicked', hcPids.some(isRunning), hcPids.join(','));
  const stopping = await run.logs.server.waitFor(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): event shutdown_stopping (\S+)/, 180e3);
  const saved = receipt(ctx);
  let parsed = null;
  try { parsed = JSON.parse(saved); } catch {}
  if (outcome === 'unconfirmed') {
    run.check('bare 2xx leaves saveOutcome unconfirmed', stopping && stopping[1] === 'unconfirmed', stopping && stopping[1]);
    run.check('shutdown save receipt committed', parsed && (parsed.status === 'committed' || parsed.status === 'duplicate') && !!parsed.saveId && !!parsed.sha256, saved);
  } else {
    run.check('shutdown save delivered', stopping && stopping[1] === 'delivered' && parsed && (parsed.status === 'committed' || parsed.status === 'duplicate'), `${stopping && stopping[1]} ${saved}`);
  }
  const shutdown = await run.logs.server.waitFor(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): command #shutdown/, 60e3);
  run.check('save then #shutdown', !!shutdown);
  const seals = sealResults(run.logs.server.text());
  const producers = Object.keys(seals);
  run.check('server, HC and player each report exactly one seal result', producers.length === 2 + run.scenario.headlessClients && producers.every(id => seals[id].length === 1), JSON.stringify(seals));
  const playerSeal = client.lines(/seal done producer \S+ status \S+ (\S+)/).pop() || '';
  run.check('the player seal matched its receipt against the final segment', /status sealed done\b/.test(playerSeal) && Object.values(seals).every(([result]) => result === 'done'), playerSeal);
}

const SCENARIOS = {
  'open-live': {
    description: 'Player and HC shutdown: no seal on the old event, seal on drain, one player kick, HC stays, bare 2xx is unconfirmed',
    scenario: { objects: 5, headlessClients: 1, player: true, sealProbe: true, saveProxy: 'stub' },
    run: (run, ctx) => openLive(run, ctx, 'unconfirmed'),
  },
  'open-delivered': {
    description: 'The real receipts API commits the shutdown save and the extension records delivered',
    scenario: { objects: 5, headlessClients: 1, player: true, sealProbe: true, saveProxy: 'pass' },
    run: (run, ctx) => openLive(run, ctx, 'delivered'),
  },
};

module.exports = { SCENARIOS };
