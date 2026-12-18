const STRUCTURAL = [
  {
    pattern: /^mission\.(killsByMethod|casualtiesBySide|gaps)(\.|$)/,
    reason: 'legacy missionStats only increments vehiclesDestroyed; method, casualty and gap figures are telemetry-only',
  },
  {
    pattern: /^players\.[^.]+\.kills\.(asUavOperator|asVehicleCrew|friendlyFire|civilians|captives|collisions)$/,
    reason: 'legacy kill processor only increments direct and indirect; the split lines are telemetry contract figures',
  },
  {
    pattern: /^players\.[^.]+\.killsByWeaponType(\.|$)/,
    reason: 'legacy kill processor does not write kills by weapon type',
  },
  {
    pattern: /^players\.[^.]+\.(fpsMin|fpsMax|fpsAverage|fpsP1)$/,
    reason: 'this mission does not record performance samples',
  },
];

function isLeaf(value) {
  return value === null || typeof value !== 'object';
}

function flatten(value, prefix, out) {
  if (isLeaf(value)) {
    out.push([prefix, value]);
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) out.push([prefix, []]);
    value.forEach((item, index) => flatten(item, `${prefix}[${index}]`, out));
    return;
  }
  const keys = Object.keys(value).filter(key => !['id', '_id', 'missionSessionId', 'playerUid'].includes(key));
  if (keys.length === 0) out.push([prefix, {}]);
  for (const key of keys.sort()) flatten(value[key], prefix ? `${prefix}.${key}` : key, out);
}

function leaves(document, prefix) {
  const out = [];
  flatten(document ?? {}, prefix, out);
  return new Map(out.filter(([path]) => path.length > 0));
}

function same(left, right) {
  if (typeof left === 'number' && typeof right === 'number') return Object.is(left, right) || Math.abs(left - right) < 0.001;
  return JSON.stringify(left) === JSON.stringify(right);
}

function absent(value) {
  return value === undefined || value === null || value === 0 || value === '' ||
    (Array.isArray(value) && value.length === 0) ||
    (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);
}

function explain(path, legacyValue, telemetryValue, allow) {
  for (const entry of [...STRUCTURAL, ...allow]) {
    if (!entry.pattern.test(path)) continue;
    if (entry.maxAbs !== undefined) {
      if (typeof legacyValue !== 'number' || typeof telemetryValue !== 'number') continue;
      if (Math.abs(telemetryValue - legacyValue) > entry.maxAbs) continue;
    }
    return entry.reason;
  }
  return '';
}

function compare(legacy, telemetry, allow = []) {
  const compiled = allow.map(entry => ({ pattern: new RegExp(entry.pattern), reason: entry.reason, maxAbs: entry.maxAbs }));
  const left = leaves(legacy.players, 'players');
  for (const [path, value] of leaves(legacy.mission, 'mission')) left.set(path, value);
  const right = leaves(telemetry.players, 'players');
  for (const [path, value] of leaves(telemetry.mission, 'mission')) right.set(path, value);
  const paths = [...new Set([...left.keys(), ...right.keys()])].sort();
  const rows = [];
  for (const path of paths) {
    const legacyValue = left.has(path) ? left.get(path) : undefined;
    const telemetryValue = right.has(path) ? right.get(path) : undefined;
    if (same(legacyValue, telemetryValue) || (absent(legacyValue) && absent(telemetryValue))) continue;
    const reason = explain(path, legacyValue, telemetryValue, compiled);
    const difference = typeof legacyValue === 'number' && typeof telemetryValue === 'number' ? telemetryValue - legacyValue : 'n/a';
    rows.push({
      path,
      legacy: legacyValue === undefined ? '' : legacyValue,
      telemetry: telemetryValue === undefined ? '' : telemetryValue,
      difference,
      reason,
    });
  }
  return { rows, unexplained: rows.filter(row => !row.reason) };
}

function table(rows) {
  const header = '| figure | legacy | telemetry | difference | reason |';
  const rule = '| --- | --- | --- | --- | --- |';
  const body = rows.map(row => `| ${row.path} | ${show(row.legacy)} | ${show(row.telemetry)} | ${show(row.difference)} | ${row.reason || 'UNEXPLAINED'} |`);
  return [header, rule, ...body].join('\n');
}

function show(value) {
  if (typeof value === 'string') return value.replaceAll('|', '/');
  return JSON.stringify(value);
}

module.exports = { compare, table, STRUCTURAL };
