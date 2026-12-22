const fs = require('fs');
const path = require('path');
const { readCaptured } = require('./spool_lines');

function probesFrom(text) {
  return String(text || '').split(/\r?\n/).map(line => {
    const match = line.match(/\[LC\] (\S+) (\S+) ([\d.]+) (.*)$/);
    return match ? { event: match[1], role: match[2], tick: +match[3], data: match[4].trim() } : null;
  }).filter(Boolean);
}

function eventsFrom(text, name) {
  const out = [];
  let pending = null;
  for (const probe of probesFrom(text).filter(item => item.event === name)) {
    const part = probe.data.match(/^#part (\d+) (\d+) \|(.*)\|$/);
    if (!part) {
      out.push(probe.data);
      continue;
    }
    if (+part[1] === 0) pending = '';
    if (pending === null) continue;
    pending += part[3];
    if (+part[1] === +part[2] - 1) {
      out.push(pending);
      pending = null;
    }
  }
  return out;
}

function profilesPath(text) {
  const match = String(text || '').match(/-profiles=(?:"([^"]+)"|(\S+))/i);
  return match ? (match[1] || match[2]) : '';
}

function runDirFrom(text) {
  const profiles = profilesPath(text);
  if (!profiles) return '';
  return path.dirname(path.dirname(profiles));
}

function telemetryRoots(text, extra = {}) {
  const roots = [];
  const out = runDirFrom(text);
  if (out) roots.push(path.join(out, 'telemetry'));
  const exe = (String(text || '').match(/"([^"]+arma3server_x64\.exe)"/i) || String(text || '').match(/(\S+arma3server_x64\.exe)/i) || [])[1];
  if (exe) roots.push(path.join(path.dirname(exe), 'uksf_telemetry'));
  const local = extra.localAppData || process.env.LOCALAPPDATA || '';
  if (local) roots.push(path.join(local, 'UKSF', 'telemetry'));
  return roots;
}

function archiveDir(text) {
  const out = runDirFrom(text);
  return out ? path.join(out, 'telemetry-archive') : '';
}

function archiveEntries(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}$/.test(name)).map(sha256 => ({ sha256 }));
}

function producersFor(text, runId, extra = {}) {
  const store = archiveDir(text);
  return readCaptured(telemetryRoots(text, extra), store, archiveEntries(store), runId);
}

function failClosed(name, ok, detail, expected = 'ok') {
  return [name, ok ? expected : detail, expected];
}

function exact(name, actual, expected) {
  return [name, actual, expected];
}

module.exports = {
  probesFrom, eventsFrom, runDirFrom, telemetryRoots, archiveDir, archiveEntries, producersFor, failClosed, exact,
};
