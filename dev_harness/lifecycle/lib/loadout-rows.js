const WEAPON_SLOTS = new Set([0, 1, 2, 8]);
const CONTAINER_SLOTS = new Set([3, 4, 5]);

function emptyLoadout() {
  return [[], [], [], [], [], [], '', '', [], []];
}

function decodeWeapon(text) {
  if (!text) return [];
  const parts = text.split('|');
  while (parts.length < 7) parts.push('');
  return parts.slice(0, 7);
}

function decodeContainer(text) {
  if (!text) return [];
  const semi = text.indexOf(';');
  const cls = semi < 0 ? text : text.slice(0, semi);
  if (!cls) return [];
  const body = semi < 0 ? '' : text.slice(semi + 1);
  const items = body ? body.split(',').filter(Boolean).map(item => {
    const star = item.lastIndexOf('*');
    return [item.slice(0, star), Number(item.slice(star + 1))];
  }) : [];
  return [cls, items];
}

function decodeSlot(index, text) {
  if (WEAPON_SLOTS.has(index)) return decodeWeapon(text);
  if (CONTAINER_SLOTS.has(index)) return decodeContainer(text);
  if (index === 9) return text ? text.split('|') : [];
  return text || '';
}

function applyLoadout(loadout, row) {
  const next = loadout.map(slot => (Array.isArray(slot) ? JSON.parse(JSON.stringify(slot)) : slot));
  if (row.kind === 47) {
    for (let i = 0; i < 10; i += 1) next[i] = decodeSlot(i, row.fields[i + 1] ?? '');
    return next;
  }
  for (let i = 1; i + 1 < row.fields.length; i += 2) {
    const slot = Number(row.fields[i]);
    next[slot] = decodeSlot(slot, row.fields[i + 1] ?? '');
  }
  return next;
}

function magClass(magazine) {
  return Array.isArray(magazine) && magazine.length ? String(magazine[0] ?? '') : '';
}

function stripWeapon(weapon) {
  if (!Array.isArray(weapon) || !weapon.length || !weapon[0]) return [];
  return [
    String(weapon[0] || ''),
    String(weapon[1] || ''),
    String(weapon[2] || ''),
    String(weapon[3] || ''),
    magClass(weapon[4]),
    magClass(weapon[5]),
    String(weapon[6] || ''),
  ];
}

function stripContainer(container) {
  if (!Array.isArray(container) || !container.length || !container[0]) return [];
  const counts = new Map();
  const order = [];
  for (const item of container[1] || []) {
    if (!Array.isArray(item) || !item[0]) continue;
    const cls = String(item[0]);
    const count = Number(item[1] ?? 0);
    if (!Number.isFinite(count) || count <= 0) continue;
    if (!counts.has(cls)) order.push(cls);
    counts.set(cls, (counts.get(cls) || 0) + count);
  }
  return [String(container[0]), order.map(cls => [cls, counts.get(cls)])];
}

function stripLoadout(raw) {
  const linked = Array.isArray(raw[9]) ? raw[9].map(item => (typeof item === 'string' ? item : '')) : [];
  return [
    stripWeapon(raw[0]),
    stripWeapon(raw[1]),
    stripWeapon(raw[2]),
    stripContainer(raw[3]),
    stripContainer(raw[4]),
    stripContainer(raw[5]),
    typeof raw[6] === 'string' ? raw[6] : '',
    typeof raw[7] === 'string' ? raw[7] : '',
    stripWeapon(raw[8]),
    linked,
  ];
}

function armed(loadout) {
  const carried = slot => Array.isArray(slot) && !!slot[0];
  return { primary: carried(loadout[0]), launcher: carried(loadout[1]), handgun: carried(loadout[2]) };
}

function same(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function diffSlots(before, after) {
  const slots = [];
  for (let i = 0; i < 10; i += 1) if (!same(before[i], after[i])) slots.push(i);
  return slots;
}

function slotsOf(row) {
  if (row.kind === 47) return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const slots = [];
  for (let i = 1; i + 1 < row.fields.length; i += 2) slots.push(Number(row.fields[i]));
  return slots;
}

function matchSteps(rows, steps) {
  const failures = [];
  const id = steps[0] && steps[0].id;
  const unitRows = rows.filter(row => (row.kind === 47 || row.kind === 48) && row.fields[0] === id);
  if (!unitRows.length || unitRows[0].kind !== 47) {
    failures.push(`${id || 'player'}: no kind 47 snapshot, first ${unitRows[0] ? unitRows[0].kind : 'none'}`);
    return { failures, state: emptyLoadout() };
  }
  let index = 0;
  let state = emptyLoadout();
  for (const step of steps) {
    const target = stripLoadout(step.loadout);
    if (step.name !== 'spawn' && same(state, target)) {
      failures.push(`${step.name}: loadout did not change`);
      continue;
    }
    const changed = diffSlots(state, target);
    const used = [];
    while (index < unitRows.length && !same(state, target)) {
      const row = unitRows[index];
      index += 1;
      const extra = slotsOf(row).filter(slot => !changed.includes(slot));
      if (row.kind === 48 && step.name !== 'spawn' && extra.length) {
        failures.push(`${step.name}: kind 48 has unchanged slots ${extra.join(',')} (changed ${changed.join(',') || 'none'}) row ${row.fields.join('|')}`);
      }
      if (row.kind === 47 && step.name !== 'spawn') failures.push(`${step.name}: kind 47 during a delta step`);
      state = applyLoadout(state, row);
      used.push(row);
    }
    if (!same(state, target)) {
      failures.push(`${step.name}: rebuilt loadout does not equal getUnitLoadout minus ammo: ${JSON.stringify(state)} != ${JSON.stringify(target)}`);
    } else if (step.name !== 'spawn' && !used.some(row => row.kind === 48)) {
      failures.push(`${step.name}: no kind 48 for the change`);
    }
    if (step.name === 'weapon' && same(state, target) && !(Array.isArray(state[1]) && state[1][0])) {
      failures.push('weapon: launcher slot is empty after adding a launcher');
    }
  }
  return { failures, state };
}

function offWindowFailures(producers) {
  const failures = [];
  for (const producer of producers) {
    const rows = producer.rawRows || [];
    const changes = rows.filter(row => row.kind === 42 && row.fields[0] === 'loadouts');
    const states = changes.map(row => row.fields[1]);
    if (states[0] !== '0' || states[1] !== '1') {
      failures.push(`${producer.producerId}: expected loadouts off then on, got ${JSON.stringify(states)}`);
      continue;
    }
    const off = rows.indexOf(changes[0]);
    const on = rows.indexOf(changes[1]);
    const leaked = rows.slice(off + 1, on).filter(row => row.kind === 47 || row.kind === 48);
    if (leaked.length) failures.push(`${producer.producerId}: kind ${leaked[0].kind} for ${leaked[0].fields[0]} while loadouts off`);
  }
  return failures;
}

function aiFailures(rows, aiId, onIndex) {
  const failures = [];
  const snapshots = rows.filter(row => row.kind === 47 && row.fields[0] === aiId);
  const deltas = rows.filter(row => row.kind === 48 && row.fields[0] === aiId);
  if (snapshots.length !== 1) failures.push(`${aiId}: expected 1 kind 47, got ${snapshots.length}`);
  if (deltas.length) failures.push(`${aiId}: ${deltas.length} kind 48 rows, first ${deltas[0].fields.join('|')}`);
  if (snapshots.length === 1 && rows.indexOf(snapshots[0]) < onIndex) failures.push(`${aiId}: kind 47 before loadouts came back on`);
  const loadout = snapshots.length === 1 ? applyLoadout(emptyLoadout(), snapshots[0]) : emptyLoadout();
  if (snapshots.length === 1 && !(Array.isArray(loadout[0]) && loadout[0][0])) {
    failures.push(`${aiId}: kind 47 does not show a primary weapon: ${JSON.stringify(loadout[0])}`);
  }
  return failures;
}

function wireLine(kind, fields) {
  const line = `R\t${kind}\t${fields.map(field => (field == null ? '' : String(field))).join('\t')}\n`;
  return { line: line.slice(0, -1), bytes: Buffer.byteLength(line) };
}

module.exports = {
  emptyLoadout,
  decodeSlot,
  applyLoadout,
  stripLoadout,
  armed,
  matchSteps,
  offWindowFailures,
  aiFailures,
  wireLine,
};
