const { persistenceKey, sessionId } = require('./evidence');
const { projectPersistence } = require('./project');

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
    headlessClients: (pick(doc, 'headlessClients') || []).map(client => ({ processId: pick(client, 'processId') })),
    status: {
      running: pick(status, 'running'),
      launching: pick(status, 'launching'),
      stopPhase: pick(status, 'stopPhase') || 0,
    },
  };
}

async function lifecycleRow(run) {
  const res = await run.api('GET', '/gameservers/lifecycle');
  if (res.status !== 200) throw new Error(`GET /gameservers/lifecycle returned ${res.status}: ${res.text}`);
  return ((res.json || []).find(item => item.name === run.serverName)) || null;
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
