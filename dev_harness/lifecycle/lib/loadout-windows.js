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

function loadoutSwitch(row, state) {
  return !!row && row.kind === 42 && row.fields[0] === 'loadouts' && String(row.fields[1]) === state;
}

function verifiedLoadoutReturn(rows, from, to) {
  let off = -1;
  for (let index = from; index < to; index += 1) {
    if (loadoutSwitch(rows[index], '0')) off = index;
    else if (loadoutSwitch(rows[index], '1') && off >= from) return true;
  }
  return false;
}

function loadoutPairOn(rows, after, end) {
  let off = -1;
  let on = -1;
  for (let index = after + 1; index < end; index += 1) {
    if (loadoutSwitch(rows[index], '0')) off = index;
    else if (loadoutSwitch(rows[index], '1') && off > after) on = index;
  }
  return on;
}

function lastMarker(rows, end, marker) {
  let found = -1;
  for (let index = 0; index < end; index += 1) if (marker(rows[index])) found = index;
  return found;
}

function strictReturnFailures(rows, id, steps) {
  const failures = [];
  let after = -1;
  const ordered = steps.slice().sort((left, right) => (left.at ?? rows.length) - (right.at ?? rows.length));
  for (const step of ordered) {
    const end = step.at === undefined ? rows.length : step.at;
    const on = loadoutPairOn(rows, after, end);
    if (on < 0) {
      failures.push(`${id} ${step.name}: no loadouts off/on pair`);
      continue;
    }
    const nextOff = rows.findIndex((row, index) => index > on && loadoutSwitch(row, '0'));
    const to = nextOff < 0 ? end : Math.min(end, nextOff);
    failures.push(...windowFailures(rows, id, [{ name: step.name, from: on + 1, to, count: 1, loadout: step.loadout }]));
    after = on;
  }
  return failures;
}

function lifeIdFailures(lives) {
  const failures = [];
  const seen = [];
  for (const life of lives) {
    if (!life.id) failures.push(`${life.name}: no unit id`);
    else if (seen.includes(life.id)) failures.push(`${life.name}: unit ${life.id} reuses an earlier life`);
    else seen.push(life.id);
    if ((life.firstId || '') !== (life.id || '')) failures.push(`${life.name}: first kit unit ${life.firstId || 'none'} != ${life.id || 'none'}`);
  }
  return failures;
}

function changedLifeFailures(rows, id, observed, previous) {
  if (!observed || !previous) return ['missing life kit'];
  const snaps = rows.filter(row => isSnapshot(row, id));
  if (!snaps.length) return [`${id}: no kind 47`];
  const got = decodeSnapshot(snaps[0]);
  const expected = stripLoadout(observed.loadout);
  const prior = stripLoadout(previous.loadout);
  const failures = [];
  if (!same(got, expected)) failures.push(`${id}: first kind 47 ${JSON.stringify(got)} != observed ${JSON.stringify(expected)}`);
  if (same(got, prior) || same(expected, prior)) failures.push(`${id}: first kind 47 matches the previous life's last kit`);
  return failures;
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
  const failures = kind48Failures(rows, id);
  if (first.id !== undefined && first.id !== id) failures.push(`${id} ${first.name}: unit ${first.id} != ${id}`);
  const snaps = rows.map((row, index) => ({ row, index })).filter(item => isSnapshot(item.row, id));
  if (!snaps.length) {
    failures.push(`${id} ${first.name}: no kind 47`);
    return failures;
  }
  const [head, next] = snaps;
  const headKit = decodeSnapshot(head.row);
  const expected = stripLoadout(first.loadout);
  if (!same(headKit, expected)) failures.push(`${id} ${first.name}: first kind 47 ${JSON.stringify(headKit)} != ${JSON.stringify(expected)}`);
  if (next && same(decodeSnapshot(next.row), headKit) && !verifiedLoadoutReturn(rows, head.index + 1, next.index)) failures.push(`${id} ${first.name}: duplicate first kind 47`);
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
  strictReturnFailures,
  lifeIdFailures,
  changedLifeFailures,
  claimWindowFailures,
  kitFailures,
};
