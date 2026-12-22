const { persistenceKey, sessionId } = require('./evidence');
const { projectPersistence, plainDate } = require('./project');

function pick(doc, name) {
  if (!doc || typeof doc !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(doc, name)) return doc[name];
  return doc[name.charAt(0).toUpperCase() + name.slice(1)];
}

async function serverRow(run) {
  const found = await run.mongo('gameServers', { name: run.serverName });
  if (!found.found) return null;
  const doc = found.document;
  const status = pick(doc, 'status') || {};
  return {
    id: run.serverId,
    name: pick(doc, 'name'),
    apiPort: pick(doc, 'apiPort'),
    processId: pick(doc, 'processId') || null,
    processStartedAt: pick(doc, 'processStartedAt') || null,
    headlessClients: (pick(doc, 'headlessClients') || []).map(client => ({ processId: pick(client, 'processId') })),
    status: {
      running: pick(status, 'running'),
      launching: pick(status, 'launching'),
      stopPhase: pick(status, 'stopPhase') || 0,
      killAllowedAt: plainDate(pick(status, 'killAllowedAt')),
    },
  };
}

function blank(value) {
  return value === undefined || value === null || value === '' ? null : value;
}

function mapLifecycle(doc) {
  const phases = pick(doc, 'phases') || [];
  const current = phases.at(-1);
  return {
    run: blank(pick(doc, 'run')),
    goal: blank(pick(doc, 'goal')),
    phase: current ? blank(pick(current, 'phase')) : null,
    phases: phases.map(phase => ({ goal: pick(phase, 'goal') || '', phase: pick(phase, 'phase') || '' })),
    reportedProducers: (pick(doc, 'producers') || []).map(producer => ({
      role: pick(producer, 'role') || '',
      seal: pick(producer, 'seal') || 'open',
      departed: pick(producer, 'departedSequence') != null,
    })),
  };
}

async function lifecycleRow(run) {
  const docs = await run.find('gameServerLifecycleReports', {});
  if (!docs.length) return null;
  const row = await serverRow(run);
  const started = row && row.processStartedAt ? new Date(row.processStartedAt).getTime() : 0;
  const owned = started ? docs.filter(doc => {
    const at = pick(doc, 'runAt');
    return at && new Date(at).getTime() >= started;
  }) : docs;
  const chosen = (owned.length ? owned : docs).sort((left, right) => String(pick(right, 'runAt') || '').localeCompare(String(pick(left, 'runAt') || '')))[0];
  return mapLifecycle(chosen);
}

async function persistenceDoc(run, world = 'VR') {
  const found = await run.mongo('persistenceSessions', { key: persistenceKey(run.serverName, world) });
  if (!found.found) return null;
  return projectPersistence(found.document);
}

async function missionSession(run, text) {
  const id = sessionId(text);
  if (!id) return null;
  const found = await run.mongo('missionSessions', { sessionId: id });
  return found.found ? found.document : null;
}

module.exports = { serverRow, lifecycleRow, persistenceDoc, missionSession };
