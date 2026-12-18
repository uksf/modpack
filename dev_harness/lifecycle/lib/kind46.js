function identityOf(fields) {
  return fields.slice(0, 4).map(String).join('|');
}

function consumeKind46(rows, specs) {
  const failures = [];
  const items = rows.map((row, index) => ({ row, index })).filter(item => item.row.kind === 46);
  const used = new Set();
  const consumed = new Set();
  for (const spec of specs) {
    const identity = [spec.source, spec.sourceClass, spec.sink, spec.player].map(String).join('|');
    const from = spec.from ?? -Infinity;
    const to = spec.to ?? Infinity;
    const tolerance = Number(spec.tolerance);
    const eligible = item => {
      if (used.has(item) || item.index < from || item.index >= to) return false;
      const fields = item.row.fields.map(String);
      return fields.length === 5 && identityOf(fields) === identity;
    };
    const positive = item => {
      const litres = Number(item.row.fields[4]);
      return Number.isFinite(litres) && litres > 0;
    };
    if (spec.mode === 'sum') {
      const count = Number.isInteger(spec.count) && spec.count > 0 ? spec.count : 1;
      const matches = items.filter(item => eligible(item) && positive(item));
      const listed = matches.map(item => item.row.fields.map(String).join('|')).join(', ');
      const who = `${spec.player || 'empty'} on ${spec.sink}`;
      if (matches.length !== count) {
        failures.push(`${spec.name}: ${matches.length} rows not ${count} for ${who}${listed ? `: ${listed}` : ''}`);
        matches.forEach(item => used.add(item));
      } else {
        const total = matches.reduce((sum, item) => sum + Number(item.row.fields[4]), 0);
        if (Math.abs(total - Number(spec.litres)) > tolerance) {
          failures.push(`${spec.name}: litres ${total} not ${spec.litres} for ${who}`);
        } else {
          consumed.add(identity);
        }
        matches.forEach(item => used.add(item));
      }
      continue;
    }
    const match = items.find(item => eligible(item) && positive(item) && Math.abs(Number(item.row.fields[4]) - Number(spec.litres)) <= tolerance);
    if (!match) {
      const near = items.find(item => eligible(item));
      const got = near ? near.row.fields[4] : 'none';
      failures.push(`${spec.name}: litres ${got} not ${spec.litres} for ${spec.player || 'empty'} on ${spec.sink}`);
    } else {
      used.add(match);
      consumed.add(identity);
    }
  }
  for (const item of items) {
    if (used.has(item)) continue;
    const fields = item.row.fields.map(String);
    const key = fields.join('|');
    const litres = Number(fields[4]);
    if (fields.length !== 5) failures.push(`extra kind 46 ${key} has ${fields.length} fields not 5`);
    else if (!Number.isFinite(litres)) failures.push(`extra kind 46 ${key} not finite`);
    else if (litres <= 0) failures.push(`extra kind 46 ${litres === 0 ? 'zero' : 'negative'} ${key}`);
    else if (consumed.has(identityOf(fields))) failures.push(`extra kind 46 duplicated ${key}`);
    else failures.push(`extra kind 46 identity ${key}`);
  }
  return failures;
}

module.exports = { consumeKind46 };
