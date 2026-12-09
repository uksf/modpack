const fs = require('fs');

function parse(files, target, seconds) {
  const machines = [];
  for (const file of files) {
    if (!file || !fs.existsSync(file)) continue;
    let current = null;
    const entries = {};
    for (const line of fs.readFileSync(file, 'latin1').split(/\r?\n/)) {
      const marker = line.match(/\[LCOWNER\] (BEGIN|END) (\S+) (\S+) (\d+) (on|fps)/);
      if (marker) {
        const [, kind, role, slot, count, window] = marker;
        const key = `${role}:${slot}`;
        const entry = entries[key] ||= { role, slot, rows: [], fps: [], complete: {} };
        if (kind === 'BEGIN') current = { entry, window, count: +count };
        else if (current && current.entry === entry && current.window === window && current.count === +count) {
          entry.complete[window] = entry[window === 'on' ? 'rows' : 'fps'].length === +count;
          current = null;
        }
        continue;
      }
      const row = line.match(/\[LCOWNER\] (ROW|FPS) (\[.*\])\s*$/);
      if (row && current && ((row[1] === 'ROW') === (current.window === 'on'))) {
        try { current.entry[row[1] === 'ROW' ? 'rows' : 'fps'].push(JSON.parse(row[2])); } catch { current.entry.complete.invalid = true; }
      }
    }
    for (const entry of Object.values(entries)) {
      const units = {};
      for (const row of entry.rows) {
        const time = row[0][0] * 3600000 + row[0][1];
        (units[row[1]] ||= []).push(time);
      }
      const details = Object.fromEntries(Object.entries(units).map(([id, times]) => {
        const gaps = times.slice(1).map((time, i) => (time - times[i] + 86400000) % 86400000);
        return [id, { rows: times.length, rate: times.length / seconds, target, monotonic: gaps.every(gap => gap > 0 && gap < 43200000), maxGapMs: gaps.length ? Math.max(...gaps) : null }];
      }));
      const fps = {};
      for (const window of ['on', 'off']) {
        const samples = entry.fps.filter(row => row[0] === window);
        fps[window] = samples.length ? { samples: samples.length, mean: samples.reduce((n, row) => n + row[1], 0) / samples.length, min: Math.min(...samples.map(row => row[2])) } : null;
      }
      machines.push({ file, role: entry.role, slot: entry.slot, units: details, fps, complete: entry.complete });
    }
  }
  return machines;
}

module.exports = { parse };
