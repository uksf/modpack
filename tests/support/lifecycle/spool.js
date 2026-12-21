const path = require('path');
const { readCaptured } = require('../../capture/spool_lines');

function telemetryProducers(runId) {
  if (!runId) return [];
  const roots = [];
  if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry'));
  return readCaptured(roots, '', [], runId);
}

module.exports = { telemetryProducers };
