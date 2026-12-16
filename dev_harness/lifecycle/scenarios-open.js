const fs = require('fs'), path = require('path');
const { isRunning } = require('./lib/arma');
const { sealResults } = require('./lib/open-checks');

function receipt(ctx) {
  try { return fs.readFileSync(ctx.saveReceiptFile, 'utf8').trim().split('\n').filter(Boolean).pop(); } catch { return ''; }
}

async function openLive(run, ctx, outcome) {
  await run.stop();
  const drain = await run.logs.server.waitFor(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain \S+ shutdown 45 30/, 120e3);
  run.check('drain waits for participants up to 45 s', !!drain, drain && drain[0]);
  const sealed = await run.logs.server.waitForCount(/\[UKSF\] \(telemetry\) (?:INFO|WARNING|ERROR): seal begin/, 1, 60e3);
  const client = run.logs.client;
  const clientSeal = await client.waitFor(/seal begin/, 60e3);
  if (run.player && run.player.rpt) fs.copyFileSync(run.player.rpt, path.join(ctx.out, 'client.rpt'));
  run.check('seal starts on phase drain', !!sealed && !!clientSeal, `server=${sealed && sealed[0]} client=${clientSeal && clientSeal[0]}`);
  const kicks = await run.logs.server.waitForCount(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): kick /, 1, 90e3);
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
    description: 'Player and HC shutdown: seal on drain, one player kick, HC stays, bare 2xx is unconfirmed',
    scenario: { objects: 5, headlessClients: 1, player: true, sealProbe: true, saveProxy: 'stub' },
    run: (run, ctx) => openLive(run, ctx, 'unconfirmed'),
  },
  'open-delivered': {
    description: 'The real receipts API commits the shutdown save and the extension records delivered',
    scenario: { objects: 5, headlessClients: 1, player: true, sealProbe: true, saveProxy: 'pass' },
    run: (run, ctx) => openLive(run, ctx, 'delivered'),
  },
};

module.exports = SCENARIOS;
