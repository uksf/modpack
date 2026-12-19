const { decodeSnapshot, stripLoadout, isSnapshot } = require('./loadout-rows');

function same(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function kind48Failures(rows, label) {
  return rows.filter(row => row.kind === 48).map(row => `${label}: kind 48 ${row.fields.join('|')}`);
}

function windowFailures(rows, id, windows) {
  const failures = kind48Failures(rows, id);
  for (const item of windows) {
    const snaps = rows.slice(item.from, item.to).filter(row => isSnapshot(row, id));
    if (snaps.length !== item.count) failures.push(`${id} ${item.name}: expected ${item.count} kind 47, got ${snaps.length}`);
    const expected = stripLoadout(item.loadout);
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

function kitFailures(rows, id, first, steps) {
  const snaps = rows.map((row, index) => ({ row, index })).filter(item => isSnapshot(item.row, id));
  if (!snaps.length) return [`${id} ${first.name}: no kind 47`];
  const failures = kind48Failures(rows, id);
  const [head, next] = snaps;
  const headKit = decodeSnapshot(head.row);
  const expected = stripLoadout(first.loadout);
  if (!same(headKit, expected)) failures.push(`${id} ${first.name}: first kind 47 ${JSON.stringify(headKit)} != ${JSON.stringify(expected)}`);
  if (next && same(decodeSnapshot(next.row), headKit) && !rows.slice(head.index + 1, next.index).some(row => row.kind === 42)) failures.push(`${id} ${first.name}: duplicate first kind 47`);
  for (const step of steps) {
    const last = snaps.filter(item => item.index < step.at).pop();
    const kit = stripLoadout(step.loadout);
    if (!last) failures.push(`${id} ${step.name}: no kind 47 before the checkpoint`);
    else if (!same(decodeSnapshot(last.row), kit)) failures.push(`${id} ${step.name}: last kind 47 ${JSON.stringify(decodeSnapshot(last.row))} != ${JSON.stringify(kit)}`);
  }
  return failures;
}

module.exports = {
  kind48Failures,
  windowFailures,
  offIntervals,
  offWindowFailures,
  areaReturnFailures,
  claimWindowFailures,
  kitFailures,
};
