const { serverRow, lifecycleRow, persistenceDoc, missionSession } = require('./session');
const { lifecycleMatches } = require('../../lifecycle/lifecycle-report');
const { playerUid } = require('./evidence');
const { assertProof } = require('./assert-proof');

const NEVER = /(?!)/;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function logText(run, role) {
  const found = await run.waitLog(role, NEVER, { timeoutMs: 1 });
  return found.text || '';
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
  const row = await serverRow(run);
  if (!row) throw new Error(`server row ${run.serverName} not found`);
  const res = await run.api('POST', `/gameservers/${row.id}/stop`);
  return res.status;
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

async function stopAndCollect(run) {
  const stopped = await run.stop();
  const text = stopped.serverLog || '';
  const exited = stopped.survivors.length === 0 && stopped.failures.length === 0;
  run.assert('graceful stop has no survivors or failures', exited ? true : JSON.stringify({ survivors: stopped.survivors, failures: stopped.failures }), true);
  return { stopped, text, exited, uid: playerUid(text) };
}

module.exports = {
  logText, waitCount, serverCommand, requestStop, waitLifecycle, watchLifecycle, recordOffline, hcUids, requireCapability,
  stopAndCollect, persistenceDoc, missionSession, serverRow, assertProof, sleep,
};
