const WEAPON_SLOTS = new Set([0, 1, 2, 8]);
const CONTAINER_SLOTS = new Set([3, 4, 5]);

const EMPTY_LOADOUT = [[], [], [], [], [], [], '', '', [], []];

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

function decodeSnapshot(row) {
  return Array.from({ length: 10 }, (_, slot) => decodeSlot(slot, row.fields[slot + 1] ?? ''));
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

function isSnapshot(row, id) {
  return row.kind === 47 && (id === undefined || row.fields[0] === id);
}

function unitRows(rows, id) {
  return rows.filter(row => isSnapshot(row, id));
}

function cutAt(rows, stamp) {
  for (let index = 0; index < rows.length; index += 1) {
    if (typeof rows[index].stamp === 'number' && rows[index].stamp > stamp) return index;
  }
  return rows.length;
}

function replay(rows, id, checkpoints) {
  const failures = [];
  const unit = [];
  rows.forEach((row, index) => {
    if (isSnapshot(row, id)) unit.push({ row, index });
  });
  let state = EMPTY_LOADOUT;
  let cursor = 0;
  checkpoints.forEach(checkpoint => {
    const started = cursor;
    while (cursor < unit.length && unit[cursor].index < checkpoint.at) {
      state = decodeSnapshot(unit[cursor].row);
      cursor += 1;
    }
    if (checkpoint.fresh && cursor === started) failures.push(`${id} ${checkpoint.name}: no kind 47 since the last checkpoint`);
    const target = stripLoadout(checkpoint.loadout);
    if (!same(state, target)) failures.push(`${id} ${checkpoint.name}: rebuilt ${JSON.stringify(state)} != getUnitLoadout minus ammo ${JSON.stringify(target)}`);
  });
  for (const item of unit.slice(cursor)) failures.push(`${id}: unexpected tail kind 47 ${item.row.fields.join('|')}`);
  return { failures, state };
}

function snapshotAfter(rows, id, marker, label) {
  const mark = rows.findIndex(marker);
  if (mark < 0) return [`${id} ${label}: no marker`];
  const snapshot = rows.findIndex((row, index) => index > mark && isSnapshot(row, id));
  if (snapshot < 0) return [`${id} ${label}: no kind 47 after marker`];
  return [];
}

function deathOrder(rows, id) {
  const failures = [];
  const first = rows.findIndex(row => isSnapshot(row, id));
  const death = rows.findIndex(row => row.kind === 4 && row.fields[0] === id);
  if (first < 0) failures.push(`${id}: no kind 47 before death`);
  if (death < 0) failures.push(`${id}: no kind 4 death row`);
  if (first >= 0 && death >= 0 && first > death) failures.push(`${id}: kind 47 follows death`);
  if (death >= 0) {
    rows.slice(death + 1).filter(row => isSnapshot(row, id)).forEach(row => {
      failures.push(`${id}: kind 47 after death ${row.fields.join('|')}`);
    });
  }
  return failures;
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
    const leaked = rows.slice(off + 1, on).filter(row => isSnapshot(row));
    if (leaked.length) failures.push(`${producer.producerId}: kind 47 for ${leaked[0].fields[0]} while loadouts off`);
  }
  return failures;
}

function afterDeletion(rows, id) {
  const deleted = rows.findIndex(row => row.kind === 29 && row.fields[0] === id);
  if (deleted < 0) return [`${id}: no kind 29 deletion row`];
  return rows.slice(deleted + 1).filter(row => isSnapshot(row, id)).map(row => `${id}: kind 47 after deletion ${row.fields.join('|')}`);
}

function classRowFailures(rows, cls, root) {
  const defined = rows.filter(row => row.kind === 25 && row.fields[0] === cls);
  if (defined.length !== 1) return [`${cls}: expected 1 kind 25, got ${defined.length}`];
  const [row] = defined;
  if (row.fields[1] !== root || !row.fields[2]) return [`${cls}: kind 25 ${row.fields.join('|')}, expected root ${root} and a display name`];
  return [];
}


module.exports = {
  decodeSnapshot,
  stripLoadout,
  armed,
  isSnapshot,
  cutAt,
  replay,
  snapshotAfter,
  deathOrder,
  expectProducers,
  offWindowFailures,
  afterDeletion,
  classRowFailures,
};
