const WEAPON_SLOTS = new Set([0, 1, 2, 8]);
const CONTAINER_SLOTS = new Set([3, 4, 5]);
const ALL_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function emptyLoadout() {
  return [[], [], [], [], [], [], '', '', [], []];
}

function decodeWeapon(text) {
  if (!text) return [];
  const parts = text.split('|');
  while (parts.length < 7) parts.push('');
  return parts.slice(0, 7);
}

function decodeItem(text) {
  const star = text.lastIndexOf('*');
  const body = text.slice(0, star);
  return [body.includes('|') ? decodeWeapon(body) : body, Number(text.slice(star + 1))];
}

function decodeContainer(text) {
  if (!text) return [];
  const semi = text.indexOf(';');
  const cls = semi < 0 ? text : text.slice(0, semi);
  if (!cls) return [];
  const body = semi < 0 ? '' : text.slice(semi + 1);
  return [cls, body ? body.split(',').filter(Boolean).map(decodeItem) : []];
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
  const entries = new Map();
  for (const item of container[1] || []) {
    if (!Array.isArray(item) || !item[0]) continue;
    const entry = Array.isArray(item[0]) ? stripWeapon(item[0]) : String(item[0]);
    const count = Number(item[1] ?? 0);
    if (!entry.length || !Number.isFinite(count) || count <= 0) continue;
    const key = JSON.stringify(entry);
    if (!entries.has(key)) entries.set(key, entry);
    counts.set(key, (counts.get(key) || 0) + count);
  }
  return [String(container[0]), [...entries].map(([key, entry]) => [entry, counts.get(key)])];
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
  return ALL_SLOTS.filter(slot => !same(before[slot], after[slot]));
}

function slotsOf(row) {
  if (row.kind === 47) return ALL_SLOTS;
  const slots = [];
  for (let i = 1; i + 1 < row.fields.length; i += 2) slots.push(Number(row.fields[i]));
  return slots.sort((left, right) => left - right);
}

function unitRows(rows, id) {
  return rows.filter(row => (row.kind === 47 || row.kind === 48) && row.fields[0] === id);
}

function timeline(rows, id, checkpoints) {
  const failures = [];
  const found = unitRows(rows, id);
  let state = emptyLoadout();
  let index = 0;
  checkpoints.forEach(checkpoint => {
    const target = stripLoadout(checkpoint.loadout);
    const row = found[index];
    index += 1;
    if (!row) {
      failures.push(`${id} ${checkpoint.name}: no row, expected kind ${checkpoint.kind}`);
      return;
    }
    const text = row.fields.join('|');
    if (row.kind !== checkpoint.kind) failures.push(`${id} ${checkpoint.name}: expected kind ${checkpoint.kind}, got kind ${row.kind} ${text}`);
    if (row.kind === 48) {
      const expected = diffSlots(state, target);
      const written = slotsOf(row);
      if (!same(written, expected)) failures.push(`${id} ${checkpoint.name}: kind 48 slots ${written.join(',')}, changed slots ${expected.join(',') || 'none'} row ${text}`);
    }
    state = applyLoadout(state, row);
    const settle = checkpoint.settleSlots || [];
    while (!same(state, target) && found[index] && found[index].kind === 48 && slotsOf(found[index]).every(slot => settle.includes(slot))) {
      state = applyLoadout(state, found[index]);
      index += 1;
    }
    if (!same(state, target)) failures.push(`${id} ${checkpoint.name}: rebuilt ${JSON.stringify(state)} != getUnitLoadout minus ammo ${JSON.stringify(target)}`);
  });
  for (const row of found.slice(index)) failures.push(`${id}: unexpected tail row kind ${row.kind} ${row.fields.join('|')}`);
  return { failures, state };
}

function producersWithRows(producers, id) {
  return producers.filter(producer => unitRows(producer.rawRows || [], id).length).map(producer => producer.producerId);
}

function expectProducers(producers, id, expected) {
  const found = producersWithRows(producers, id);
  return same(found.slice().sort(), expected.slice().sort()) ? [] : [`${id}: rows on producers ${JSON.stringify(found)}, expected ${JSON.stringify(expected)}`];
}

function offWindowFailures(producers, expected) {
  const failures = [];
  const present = producers.map(producer => producer.producerId);
  for (const id of expected) if (!present.includes(id)) failures.push(`producer ${id} missing from the reader`);
  if (!producers.length) failures.push('no producers read');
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

function afterDeletion(rows, id) {
  const deleted = rows.findIndex(row => row.kind === 29 && row.fields[0] === id);
  if (deleted < 0) return [`${id}: no kind 29 deletion row`];
  return rows.slice(deleted + 1).filter(row => (row.kind === 47 || row.kind === 48) && row.fields[0] === id).map(row => `${id}: kind ${row.kind} after deletion ${row.fields.join('|')}`);
}

function classRowFailures(rows, cls, root) {
  const defined = rows.filter(row => row.kind === 25 && row.fields[0] === cls);
  if (defined.length !== 1) return [`${cls}: expected 1 kind 25, got ${defined.length}`];
  const [row] = defined;
  if (row.fields[1] !== root || !row.fields[2]) return [`${cls}: kind 25 ${row.fields.join('|')}, expected root ${root} and a display name`];
  return [];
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
  timeline,
  expectProducers,
  offWindowFailures,
  afterDeletion,
  classRowFailures,
  wireLine,
};
