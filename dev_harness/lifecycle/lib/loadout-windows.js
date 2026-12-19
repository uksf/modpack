const { decodeSnapshot, stripLoadout, isSnapshot } = require('./loadout-rows');

function same(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function tokens(value) {
  return JSON.stringify(value).match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
}

function loadoutEventName(before, after) {
  const left = new Set(tokens(before));
  const right = new Set(tokens(after));
  const changed = [...right].filter(token => !left.has(token)).concat([...left].filter(token => !right.has(token)));
  if (!changed.length) return '';
  const medical = token => token === 'FirstAidKit' || token === 'Medikit';
  const other = changed.filter(token => !token.includes('ACE_') && !token.includes('ACRE_') && !token.includes('ItemRadio') && !medical(token));
  if (other.length) return '';
  if (changed.some(token => token.includes('ACRE_') || token.includes('ItemRadio'))) return 'acre-loadout';
  if (changed.some(token => token.includes('ACE_') || medical(token))) return 'ace-loadout';
  return '';
}

function kind48Failures(rows, label) {
  return rows.filter(row => row.kind === 48).map(row => `${label}: kind 48 ${row.fields.join('|')}`);
}

function windowFailures(rows, id, windows) {
  const failures = kind48Failures(rows, id);
  for (const item of windows) {
    const snaps = rows.slice(item.from, item.to).filter(row => isSnapshot(row, id));
    if (snaps.length !== item.count) failures.push(`${id} ${item.name}: expected ${item.count} kind 47, got ${snaps.length}`);
    const expected = item.payload || stripLoadout(item.loadout);
    snaps.forEach((row, index) => {
      const got = decodeSnapshot(row);
      if (!same(got, expected)) failures.push(`${id} ${item.name}: kind 47 ${index + 1} ${JSON.stringify(got)} != ${JSON.stringify(expected)}`);
    });
  }
  return failures;
}

function offIntervals(rows) {
  const intervals = [];
  let start = -1;
  rows.forEach((row, index) => {
    if (row.kind !== 42 || row.fields[0] !== 'loadouts') return;
    const state = String(row.fields[1]);
    if (state === '0') {
      if (start < 0) start = index;
    } else if (state === '1' && start >= 0) {
      intervals.push([start + 1, index]);
      start = -1;
    }
  });
  if (start >= 0) intervals.push([start + 1, rows.length]);
  return intervals;
}

function offWindowFailures(producers, expected) {
  const failures = [];
  const present = producers.map(producer => producer.producerId);
  for (const id of expected) if (!present.includes(id)) failures.push(`producer ${id} missing from the reader`);
  if (!producers.length) failures.push('no producers read');
  for (const producer of producers) {
    const rows = producer.rawRows || [];
    failures.push(...kind48Failures(rows, producer.producerId));
    const intervals = offIntervals(rows);
    if (!intervals.length) {
      failures.push(`${producer.producerId}: expected a loadouts off interval, got none`);
      continue;
    }
    for (const [from, to] of intervals) {
      const leaked = rows.slice(from, to).filter(row => row.kind === 47);
      if (leaked.length) failures.push(`${producer.producerId}: kind 47 for ${leaked[0].fields[0]} while loadouts off`);
    }
  }
  return failures;
}

function lastMarker(rows, end, marker) {
  let found = -1;
  for (let index = 0; index < end; index += 1) if (marker(rows[index])) found = index;
  return found;
}

function areaReturnFailures(rows, id, step) {
  const end = step.at === undefined ? rows.length : step.at;
  const mark = lastMarker(rows, end, row => row.kind === 42 && row.fields[0] === 'loadouts' && String(row.fields[1]) === '1');
  if (mark < 0) return [`${id} ${step.name}: no on marker`];
  const off = rows.findIndex((row, index) => index > mark && row.kind === 42 && row.fields[0] === 'loadouts' && String(row.fields[1]) === '0');
  const to = off < 0 ? end : Math.min(end, off);
  return windowFailures(rows, id, [{ name: step.name, from: mark + 1, to, count: 1, loadout: step.loadout }]);
}

function claimWindowFailures(rows, id, step) {
  const end = step.at === undefined ? rows.length : step.at;
  const mark = lastMarker(rows, end, row => row.kind === 12 && row.fields[0] === id);
  if (mark < 0) return [`${id} ${step.name}: no kind 12 claim`];
  return windowFailures(rows, id, [{ name: step.name, from: mark + 1, to: end, count: 1, loadout: step.loadout }]);
}

function boundSteps(rows, id, steps, tail = true) {
  const failures = [];
  const windows = [];
  let from = 0;
  let previous = null;
  for (const step of steps) {
    const end = step.at;
    const expected = stripLoadout(step.loadout);
    const matches = [];
    for (let index = from; index < end; index += 1) {
      const row = rows[index];
      if (!isSnapshot(row, id)) continue;
      const decoded = decodeSnapshot(row);
      if (same(decoded, expected)) {
        matches.push(index);
        continue;
      }
      const name = loadoutEventName(previous || expected, decoded);
      if (name === 'ace-loadout' || name === 'acre-loadout') {
        windows.push({ name, from: index, to: index + 1, count: 1, payload: decoded });
        previous = decoded;
        continue;
      }
      failures.push(`${id} ${step.name}: unexpected kind 47 ${row.fields.join('|')}`);
    }
    if (matches.length !== 1) failures.push(`${id} ${step.name}: expected 1 kind 47, got ${matches.length}`);
    if (matches.length === 1) {
      windows.push({ name: step.name, from: matches[0], to: matches[0] + 1, count: 1, loadout: step.loadout });
      previous = expected;
    }
    from = end;
  }
  if (tail) {
    for (let index = from; index < rows.length; index += 1) {
      if (!isSnapshot(rows[index], id)) continue;
      const decoded = decodeSnapshot(rows[index]);
      const name = loadoutEventName(previous || decoded, decoded);
      if (name === 'ace-loadout' || name === 'acre-loadout') {
        windows.push({ name, from: index, to: index + 1, count: 1, payload: decoded });
        previous = decoded;
        continue;
      }
      failures.push(`${id}: unexpected tail kind 47 ${rows[index].fields.join('|')}`);
    }
  }
  return failures.concat(windowFailures(rows, id, windows));
}

module.exports = {
  loadoutEventName,
  kind48Failures,
  windowFailures,
  offIntervals,
  offWindowFailures,
  areaReturnFailures,
  claimWindowFailures,
  boundSteps,
};
