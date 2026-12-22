const { serverRow, lifecycleRow, persistenceDoc, missionSession } = require('./session');
const { lifecycleMatches } = require('../../lifecycle/lifecycle-report');
const { playerUid, lines } = require('./evidence');
const { framesOk } = require('./proofs-shutdown');
const { assertProof } = require('./assert-proof');

const NEVER = /(?!)/;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function logText(run, role) {
  const found = await run.waitLog(role, NEVER, { fromStart: true, timeoutMs: 1 });
  return found.text || '';
}

function awaitSeen(run, role, pattern, timeoutMs) {
  return run.waitLog(role, pattern, { fromStart: true, timeoutMs });
}

async function waitCount(run, role, pattern, count, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  for (;;) {
    const hits = [...(await logText(run, role)).matchAll(global)].map(match => match[0]);
    if (hits.length >= count) return hits;
    if (Date.now() >= deadline) return null;
    await sleep(500);
  }
}

async function serverCommand(run, body) {
  const row = await serverRow(run);
  if (!row || !row.apiPort) throw new Error(`server row ${run.serverName} has no apiPort`);
  const res = await fetch(`http://127.0.0.1:${row.apiPort}/command`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(10e3) });
  return res.status;
}

async function requestStop(run) {
  const res = await run.api('POST', `/gameservers/${run.serverId}/stop`);
  return res.status;
}

async function launchAfterExit(run) {
  const deadline = Date.now() + 90e3;
  let last = 'player did not exit';
  for (;;) {
    try { return await run.launchPlayer(); }
    catch (error) {
      last = error.message;
      if (!/still running/.test(last)) throw error;
      if (Date.now() >= deadline) throw new Error(`player still running after 90 s: ${last}`);
      await sleep(500);
    }
  }
}

async function waitLifecycle(run, expected, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = { ok: false, detail: 'no lifecycle row', row: null };
  for (;;) {
    const row = await lifecycleRow(run).catch(error => ({ error: error.message }));
    if (row && !row.error) {
      last = { ...lifecycleMatches(row, expected), row };
      if (last.ok) return last;
    } else if (row && row.error) last = { ok: false, detail: row.error, row: null };
    if (Date.now() >= deadline) return last;
    await sleep(500);
  }
}

function watchLifecycle(run, expected) {
  let done = false;
  let best = { ok: false, detail: 'no lifecycle row', row: null };
  const loop = (async () => {
    while (!done) {
      const row = await lifecycleRow(run).catch(() => null);
      if (row) {
        const match = lifecycleMatches(row, expected);
        const score = (row.phases || []).length + (row.reportedProducers || []).length;
        if (match.ok || score >= (best.score || 0)) best = { ...match, row, score };
        if (match.ok) return;
      }
      await sleep(250);
    }
  })();
  return async () => {
    done = true;
    await loop;
    return best;
  };
}

async function recordOffline(run, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const row = await serverRow(run);
    const status = (row && row.status) || {};
    if (row && !status.running && !status.launching && !status.stopPhase && !row.processId) return true;
    if (Date.now() >= deadline) return false;
    await sleep(1000);
  }
}

function hcUids(text) {
  const uids = new Set();
  for (const match of String(text || '').matchAll(/\[LC\] playerConnected server \S+ (HC\S*)/g)) uids.add(match[1]);
  return [...uids];
}

function requireCapability(run, capability, present) {
  if (!present) throw new Error(`waiting on arma-run capability: ${capability}`);
}

async function stopAndCollect(run, { frames = true, stopping = run.stop(), boxes } = {}) {
  const stopped = await stopping;
  const refused = stopped.failures.find(failure => /api stop \d+/.test(failure));
  run.assert('website stop accepted', refused || 200, 200);
  const text = stopped.serverLog || '';
  const exited = stopped.survivors.length === 0 && stopped.failures.length === 0;
  run.assert('graceful stop has no survivors or failures', exited ? true : JSON.stringify({ survivors: stopped.survivors, failures: stopped.failures }), true);
  run.assert('API record returns to offline', await recordOffline(run, 90e3), true);
  if (frames) run.assert('server frame time stays under 1000 ms from shutdown start to save outcome', framesOk(text) ? true : 'no in-window frame sample under 1000 ms', true);
  const uid = playerUid(text);
  if (boxes === undefined) return { stopped, text, exited, uid };
  const doc = await persistenceDoc(run);
  assertProof(run, savedChecks({ text, doc, uid, boxes }));
  return { stopped, text, exited, uid, doc };
}

function savedChecks({ text, doc, uid, boxes, saved = true, player = true }) {
  const outcome = lines(text, /Shutdown save outcome/).join(' | ');
  const ended = lines(text, /Sending mission_ended/).join(' | ');
  const checks = [
    [`save outcome ${saved ? 'delivered' : 'not delivered'}`, saved === /outcome: delivered/.test(outcome), outcome],
    [`mission_ended reports saved=${saved}`, new RegExp(`saved: ${saved}`).test(ended), ended],
  ];
  if (!saved) return checks.concat([['API stored nothing', !doc, JSON.stringify(doc)]]);
  checks.push([`API stored ${boxes} boxes`, !!doc && (doc.typeCounts.Box_NATO_Ammo_F || 0) === boxes, JSON.stringify(doc && doc.typeCounts)]);
  if (player) checks.push(['API stored the player', !!(doc && doc.players[uid]), JSON.stringify(doc && Object.keys(doc.players))]);
  return checks;
}

module.exports = {
  logText, awaitSeen, waitCount, serverCommand, requestStop, launchAfterExit, waitLifecycle, watchLifecycle, recordOffline, hcUids, requireCapability,
  stopAndCollect, savedChecks, persistenceDoc, missionSession, serverRow, assertProof, sleep,
};
