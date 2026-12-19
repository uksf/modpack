function flatten(value, prefix, out) {
  if (value === null || typeof value !== 'object') {
    out.set(prefix, value);
    return;
  }
  for (const key of Object.keys(value).filter(key => !['id', '_id', 'missionSessionId', 'playerUid'].includes(key)).sort()) {
    flatten(value[key], Array.isArray(value) ? `${prefix}[${key}]` : `${prefix}.${key}`, out);
  }
}

function leaves(document) {
  const out = new Map();
  flatten(document?.players ?? {}, 'players', out);
  flatten(document?.mission ?? {}, 'mission', out);
  return out;
}

function differences(legacy, telemetry) {
  const left = leaves(legacy);
  const right = leaves(telemetry);
  const rows = [];
  for (const path of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    const before = left.get(path) ?? 0;
    const after = right.get(path) ?? 0;
    if (typeof before === 'number' && typeof after === 'number' ? Math.abs(before - after) < 0.001 : before === after) continue;
    rows.push({ path, legacy: before, telemetry: after });
  }
  return rows;
}

function table(rows) {
  const body = rows.map(row => `| ${row.path} | ${JSON.stringify(row.legacy)} | ${JSON.stringify(row.telemetry)} |`);
  return ['| figure | legacy | telemetry |', '| --- | --- | --- |', ...body].join('\n');
}

function expect(document, uid, expected) {
  return expected.map(({ name, path, value, tolerance = 0 }) => {
    const mission = path[0] === 'mission';
    const actual = (mission ? path.slice(1) : path).reduce((node, key) => node?.[key], mission ? document?.mission : document?.players?.[uid]);
    const passed = typeof actual === 'number' && Math.abs(actual - value) <= tolerance;
    return { name, passed, detail: `${path.join('.')} expected ${value}${tolerance ? ` ±${tolerance}` : ''}, got ${JSON.stringify(actual)}` };
  });
}

module.exports = { differences, table, expect };
