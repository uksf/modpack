const fs = require('fs');
const path = require('path');
const { readCaptured } = require('../../capture/spool_lines');

function runFolder(serverText) {
  const match = String(serverText || '').match(/-profiles=(?:"([^"]+)"|(\S+))/i);
  return match ? path.dirname(path.dirname(match[1] || match[2])) : '';
}

function archiveEntries(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}$/.test(name)).map(sha256 => ({ sha256 }));
}

function telemetryProducers(runId, serverText, localAppData = process.env.LOCALAPPDATA) {
  if (!runId) return [];
  const folder = runFolder(serverText);
  if (!folder) throw new Error('server log has no -profiles argument, so the run archive cannot be read');
  const archive = path.join(folder, 'telemetry-archive');
  const roots = [path.join(folder, 'telemetry')];
  if (localAppData) roots.push(path.join(localAppData, 'UKSF', 'telemetry'));
  return readCaptured(roots, archive, archiveEntries(archive), runId);
}

module.exports = { telemetryProducers };
