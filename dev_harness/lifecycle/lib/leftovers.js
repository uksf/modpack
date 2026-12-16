const fs = require('fs');
const path = require('path');

function isRunId(id) {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
}

function runIdsFromText(text) {
  const ids = new Set();
  const source = String(text || '');
  for (const pattern of [
    /\[UKSF\] \(api\) \w+: Mission session: ([a-f0-9-]+)/gi,
    /\[LCTOKEN\] stored ([a-f0-9-]+)/gi,
    /\[CAPTURESPEC\] run (\S+)/g,
    /\[LCLANE\] run ([a-f0-9-]+)/gi,
    /\[LCOWNER\] CAPTURE \S+ \S+ ([a-f0-9-]+)/g,
    /\[LCOPEN\] active \S+ .* run ([a-f0-9-]+)/gi,
    /\[LCSEAT\] done \S+ \S+ \S+ \S+ ([a-f0-9-]+)/gi,
  ]) {
    for (const match of source.matchAll(pattern)) {
      const id = match[1].replace(/["']/g, '');
      if (isRunId(id)) ids.add(id);
    }
  }
  return [...ids];
}

function removePlayerSpools(ids, root = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry') : '') {
  if (!root || !fs.existsSync(root)) return [];
  const removed = [];
  for (const id of new Set(ids.filter(isRunId))) {
    const folder = path.join(root, id);
    if (!fs.existsSync(folder)) continue;
    fs.rmSync(folder, { recursive: true, force: true });
    removed.push(folder);
  }
  return removed;
}

function pruneServerLogs(serverDir, since) {
  const logs = path.join(serverDir, 'logs');
  if (!fs.existsSync(logs)) return [];
  const removed = [];
  for (const name of fs.readdirSync(logs)) {
    if (!/^uksf_.*\.log$/i.test(name)) continue;
    const file = path.join(logs, name);
    if (fs.statSync(file).birthtimeMs >= since) {
      fs.rmSync(file, { force: true });
      removed.push(file);
    }
  }
  return removed;
}

function sameDirectory(a, b) {
  return path.resolve(a.replace(/^\\\\\?\\/, '')).toLowerCase() === path.resolve(b).toLowerCase();
}

function unlinkTelemetryJunction(serverDir, runTarget) {
  const junction = path.join(serverDir, 'uksf_telemetry');
  let stat;
  try { stat = fs.lstatSync(junction); } catch { return false; }
  if (!stat.isSymbolicLink() || !sameDirectory(fs.readlinkSync(junction), runTarget)) return false;
  fs.unlinkSync(junction);
  return true;
}

module.exports = { runIdsFromText, removePlayerSpools, pruneServerLogs, unlinkTelemetryJunction };
