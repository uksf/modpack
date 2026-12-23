const { producersFor } = require('./evidence');
const { savedChecks, persistenceDoc, recordOffline, assertProof } = require('../support/lifecycle/scenario-run');
const { playerUid } = require('../statistics/statistics');

const ROLE_LOG = { server: 'server', 'hc:1': 'hc', player: 'player' };
const LOG_ROLE = { server: 'server', 'hc:1': 'hc', player: 'client' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let serial = 0;

async function logText(run, role) {
  const found = await run.waitLog(role, /$^/, { fromStart: true, timeoutMs: 1 });
  return found.text || '';
}

async function waitFrom(run, role, pattern, cursor, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let tail = '';
  for (;;) {
    tail = (await logText(run, role)).slice(cursor || 0);
    const match = tail.match(pattern);
    if (match) return { match, text: tail };
    if (Date.now() >= deadline) return { match: null, text: tail };
    await sleep(Math.min(200, Math.max(1, deadline - Date.now())));
  }
}

async function step(run, action, role, payload, options = {}) {
  serial += 1;
  const result = await run.sqf(action, {
    id: `${action}-${role.replace(':', '')}-${serial}`,
    role,
    payload,
    expect: options.expect === undefined ? true : options.expect,
    scheduled: Boolean(options.scheduled),
    timeoutSeconds: options.timeoutSeconds || 60,
  });
  if (!result.pass) {
    throw new Error(`${role} ${action} ${payload || ''} failed: ${result.detail || JSON.stringify(result.observed)}`);
  }
  return result;
}

async function logSize(run, role) {
  return (await logText(run, ROLE_LOG[role])).length;
}

async function start(run, script, roles) {
  const cursors = {};
  for (const role of roles) {
    cursors[role] = await logSize(run, role);
    await step(run, 'start', role, script);
  }
  return cursors;
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function scriptEnd(run, script, role, cursor, timeoutMs) {
  const pattern = new RegExp(`\\[LC\\] scriptEnd ${LOG_ROLE[role]} \\S+ ${escape(script)} (\\S*)`);
  const found = await waitFrom(run, ROLE_LOG[role], pattern, cursor, timeoutMs);
  if (!found.match) throw new Error(`${role} ${script} did not end within ${timeoutMs} ms`);
  return found.match[1];
}

async function waitServer(run, pattern, cursor, timeoutMs, what) {
  const found = await waitFrom(run, 'server', pattern, cursor, timeoutMs);
  if (!found.match) throw new Error(`${what} not seen in the server log within ${timeoutMs} ms`);
  return found.match;
}

async function cleanup(run) {
  const cursor = await logSize(run, 'server');
  const tag = `c${serial + 1}`;
  await step(run, 'cleanup', 'server', tag);
  const done = await waitServer(run, new RegExp(`\\[LC\\] cleanupDone server \\S+ ${tag} (\\d+)`), cursor, 40e3, `cleanup ${tag}`);
  run.assert(`cleanup ${tag} left no fixtures`, Number(done[1]), 0);
}

async function fullText(run, role) {
  return logText(run, role);
}

async function stopAndRead(run, runId) {
  const stopped = await run.stop();
  run.assert('no game process survives the stop', stopped.survivors.length, 0);
  run.assert('server ran its own #shutdown', /serverCommand '#shutdown' by server/.test(stopped.serverLog), true);
  const text = stopped.serverLog || await fullText(run, 'server');
  return { text, producers: runId ? producersFor(text, runId) : [] };
}

function shutdownFrames(text) {
  const window = text.match(/request shutdown generation[\s\S]*?command #shutdown/);
  if (!window) return 'no complete shutdown in the server log';
  if (!/\[PERFLOG\] server /.test(text)) return 'the server performance log is off';
  const slow = [...window[0].matchAll(/\[PERFLOG\]\[SLOW\] server t=\S+ ms=(\d+)/g)].map(match => Number(match[1])).filter(ms => ms >= 1000);
  return slow.length ? `slow frames ${slow.join(', ')} ms` : 'ok';
}

async function stopSaved(run, world = 'VR') {
  const { text } = await stopAndRead(run, '');
  const uid = playerUid(text);
  assertProof(run, savedChecks({ text, doc: await persistenceDoc(run, world), uid, boxes: 0 }));
  run.assert('API record returns to offline', await recordOffline(run, 90e3), true);
  run.assert('server frame time stays under 1000 ms during the shutdown', shutdownFrames(text), 'ok');
  return { text, uid };
}

function apply(run, prefix, pairs) {
  for (const [name, actual, expected] of pairs) run.assert(`${prefix}: ${name}`, actual, expected);
}

function selectCases(all, wanted) {
  if (!wanted) return all;
  const ids = wanted.split(',').map(id => id.trim()).filter(Boolean);
  const unknown = ids.filter(id => !all.some(item => item.id === id));
  if (unknown.length) throw new Error(`unknown case ${unknown.join(',')}; known ${all.map(item => item.id).join(',')}`);
  return ids.map(id => all.find(item => item.id === id));
}

async function runBatch(run, cases, wanted) {
  const chosen = selectCases(cases, wanted);
  let runId = '';
  for (const item of chosen) {
    const cursors = await start(run, item.script, item.roles);
    const waitRole = item.waitRole || item.roles[0];
    const ended = await scriptEnd(run, item.script, waitRole, cursors[waitRole], item.timeoutMs).catch(error => error.message);
    run.assert(`${item.id}: ${waitRole} script ended`, /did not end/.test(ended) ? ended : 'ended', 'ended');
    if (item.done) {
      const done = await waitServer(run, item.done, cursors.server, item.timeoutMs, `${item.id} completion`).then(() => 'seen', error => error.message);
      run.assert(`${item.id}: completion line`, done, 'seen');
    }
    if (/^[a-f0-9-]{8,}$/i.test(ended)) runId = runId || ended;
    await cleanup(run);
  }
  const { text, producers } = await stopAndRead(run, runId);
  run.assert('capture run id logged', /^[a-f0-9-]{8,}$/i.test(runId), true);
  for (const item of chosen) apply(run, item.id, item.proof(text, producers));
  return { text, producers, runId };
}

function lifecycleRow(run) {
  return {
    serverName: run.serverName,
    api: {
      async lifecycle(name) {
        const res = await run.api('GET', '/gameservers/lifecycle');
        if (res.status !== 200) throw new Error(`GET /gameservers/lifecycle returned ${res.status}: ${res.text}`);
        return (res.json || []).find(server => server.name === name) || null;
      },
    },
  };
}

function requireCapability(run, method, capability) {
  if (typeof run[method] !== 'function') throw new Error(`this scenario needs the runner's ${capability} (run.${method}), which this arma-run does not provide`);
}

module.exports = { lifecycleRow, requireCapability, step, start, scriptEnd, waitServer, waitFrom, cleanup, fullText, stopAndRead, stopSaved, apply, selectCases, runBatch };
