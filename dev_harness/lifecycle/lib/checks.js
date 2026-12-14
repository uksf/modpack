const fs = require('fs'), path = require('path');
const { probes } = require('./logs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const fullKey = (key, world = 'VR') => `uksf_persistence_key_${world}_${key}`;

function apiLogText(ctx) {
  return fs.readdirSync(ctx.out).filter(f => /^api-.*\.log$/.test(f)).map(f => fs.readFileSync(path.join(ctx.out, f), 'utf8')).join('\n');
}

function order(run, patterns) {
  const text = run.logs.server.text();
  const at = patterns.map(p => text.search(p));
  return { ok: at.every(i => i >= 0) && at.every((i, n) => n === 0 || i > at[n - 1]), at };
}

function shutdownFrameWindow(log, occurrence = -1) {
  const entries = probes(log);
  const starts = entries.map((entry, index) => entry.event === 'shutdownStarted' ? index : -1).filter(index => index >= 0);
  const start = occurrence < 0 ? starts.at(occurrence) : starts[occurrence];
  if (start === undefined) return [];
  const end = entries.findIndex((entry, index) => index > start && entry.event === 'shutdownSaveFinished');
  if (end < 0) return [];
  return entries.slice(start + 1, end).filter(entry => entry.event === 'frame').map(entry => +entry.data.split(' ')[1]);
}

function checkShutdownFrames(run, occurrence = -1) {
  const frames = shutdownFrameWindow(run.logs.server, occurrence);
  run.check('server frame time stays under 1000 ms from shutdown start to save outcome', frames.length > 0 && Math.max(...frames) < 1000, `max ${Math.max(...frames)} ms over ${frames.length} samples`);
}

async function afterShutdown(run, ctx, { boxes, saved = true, player = true }) {
  const exited = await run.waitForExit(240e3);
  run.check('server and HC processes exit', exited, run.ownProcesses().map(p => p.pid).join(','));
  run.check('API record returns to offline', await run.waitForRecordOffline(90e3), run.phasesSeen().join(' > '));
  const outcome = run.logs.server.lines(/Shutdown save outcome/).join(' | ');
  run.check(`save outcome ${saved ? 'delivered' : 'not delivered'}`, saved === /outcome: delivered/.test(outcome), outcome);
  const ended = run.logs.server.lines(/Sending mission_ended/).join(' | ');
  run.check(`mission_ended reports saved=${saved}`, new RegExp(`saved: ${saved}`).test(ended), ended);
  const doc = ctx.db('persistence', { key: fullKey(run.scenario.persistenceKey, run.scenario.world) });
  if (saved) {
    run.check(`API stored ${boxes} boxes`, doc && (doc.typeCounts.Box_NATO_Ammo_F ?? 0) === boxes, JSON.stringify(doc && doc.typeCounts));
    if (player) run.check('API stored the player', doc && doc.players[run.playerUid], JSON.stringify(doc && doc.players));
  } else {
    run.check('API stored nothing', !doc, JSON.stringify(doc));
  }
  if (!run.scenario.serverFreeze) checkShutdownFrames(run);
  run.check('no automatic force-kill', !/exceeded .* ceiling|force-killing/i.test(apiLogText(ctx)));
  return doc;
}

module.exports = { sleep, fullKey, apiLogText, order, afterShutdown, shutdownFrameWindow, checkShutdownFrames };
