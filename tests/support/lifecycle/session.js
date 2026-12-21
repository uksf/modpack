const { persistenceKey, sessionId } = require('./evidence');
const { projectPersistence } = require('./project');

async function serverRow(run) {
  const res = await run.api('GET', '/gameservers');
  if (res.status !== 200) throw new Error(`GET /gameservers returned ${res.status}`);
  const servers = (res.json && res.json.servers) || [];
  return servers.find(item => item.name === run.serverName) || null;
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
