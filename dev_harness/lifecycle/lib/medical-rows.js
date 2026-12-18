const PHASE = /\[LCMED\] \(capture\) INFO: phase (\w+) (\[.*\])\s*$/;
const CASE = /\[LCMED\] \(capture\) INFO: case (\S+) (\[.*\])\s*$/;
const AREA_KINDS = [7, 8, 15, 44, 45, 46];
const REFUEL_CASES = ['transfer', 'fill', 'two-nozzles', 'player-change', 'stale', 'late-player'];

function phasesFrom(lines) {
  const phases = {};
  for (const line of lines) {
    const match = PHASE.exec(line);
    if (!match) continue;
    const values = JSON.parse(match[2]);
    const [medic, patient, truck, truckClass, car, litres, arrested, revived, filled, player] = values;
    const phase = { medic, patient, truck, truckClass, car, litres, arrested, revived };
    if (values.length > 8) phase.filled = filled;
    if (values.length > 9) phase.player = String(player);
    phases[match[1]] = phase;
  }
  return phases;
}

function casesFrom(lines) {
  const cases = {};
  for (const line of lines) {
    const match = CASE.exec(line);
    if (!match) continue;
    cases[match[1]] = JSON.parse(match[2]);
  }
  return cases;
}

const AREA_OF = { 7: 'medical', 8: 'medical', 15: 'medical', 44: 'medical', 45: 'medical', 46: 'logistics' };

function offWindow(rows, area) {
  const off = rows.findIndex(row => row.kind === 42 && row.fields[0] === area && row.fields[1] === '0');
  if (off < 0) return null;
  const on = rows.findIndex((row, index) => index > off && row.kind === 42 && row.fields[0] === area && row.fields[1] === '1');
  if (on < 0) return null;
  return rows.slice(off + 1, on);
}

function phaseFailures(rows, name, phase, phases) {
  const failures = [];
  const { medic, patient, truck, truckClass, car, litres } = phase;
  const ids = [medic, patient, truck, car];
  const mine = rows.filter(row => AREA_KINDS.includes(row.kind) && row.fields.some(field => ids.includes(field)));
  const text = kind => mine.filter(row => row.kind === kind).map(row => row.fields.map(String).join('|'));
  if (!phase.arrested) failures.push(`${name}: setup arrested ${phase.arrested}`);
  if (name === 'during') {
    const earlier = new Set(Object.entries(phases).filter(([other]) => other !== name).flatMap(([, other]) => [other.medic, other.patient, other.truck, other.car]));
    const leaked = mine.filter(row => {
      const window = offWindow(rows, AREA_OF[row.kind]);
      const whileOff = !window || window.includes(row);
      return whileOff && row.fields.some(field => ids.includes(field) && !earlier.has(field));
    });
    if (leaked.length) failures.push(`during: kind ${leaked[0].kind} written while off: ${leaked[0].fields.join('|')}`);
    return failures;
  }
  const expect = (label, got, wanted) => {
    if (JSON.stringify(got) !== JSON.stringify(wanted)) failures.push(`${name}: ${label} ${JSON.stringify(got)} not ${JSON.stringify(wanted)}`);
  };
  const revived = phase.revived ? '1' : '0';
  expect('treatments', text(44), [
    `${medic}|${patient}|leftarm|BasicBandage|ACE_fieldDressing|1`,
    `${medic}|${patient}|leftleg|Splint|ACE_splint|0`,
    `${medic}|${patient}|body|CPR||1`,
  ]);
  expect('CPR results', text(45), [`${medic}|${patient}|${revived}`]);
  const arrest = [`${patient}|1`];
  if (phase.revived) arrest.push(`${patient}|0`);
  expect('cardiac arrest', text(8), arrest);
  const unconscious = [...new Set(text(7))];
  const woke = unconscious.filter(row => row !== `${patient}|1`);
  if (!unconscious.includes(`${patient}|1`) || woke.some(row => !phase.revived || row !== `${patient}|0`)) {
    failures.push(`${name}: unconscious ${JSON.stringify(unconscious)} not ["${patient}|1"]${phase.revived ? ` or ["${patient}|1","${patient}|0"]` : ''}`);
  }
  if (name === 'full' && phase.filled === false) failures.push(`${name}: tank did not fill`);
  if (name === 'failed') return failures;
  const refuels = mine.filter(row => row.kind === 46);
  const wanted = [truck, truckClass, car, phase.player || ''];
  if (!refuels.length) {
    failures.push(`${name}: refuel rows 0 not 1`);
    failures.push(`${name}: refuel source, class, vehicle and player [] not ${JSON.stringify(wanted)}`);
    failures.push(`${name}: refuel litres undefined not ${litres}`);
    return failures;
  }
  const seen = new Set();
  for (const row of refuels) {
    const fields = row.fields.map(String);
    const key = fields.join('|');
    if (fields.length < 5) failures.push(`${name}: refuel row ${key} has ${fields.length} fields not 5`);
    if (!Number.isFinite(Number(fields[4]))) failures.push(`${name}: refuel litres ${fields[4]} not finite`);
    if (seen.has(key)) failures.push(`${name}: duplicated ${key}`);
    seen.add(key);
    if (fields.slice(0, 4).join('|') !== wanted.join('|')) {
      failures.push(`${name}: refuel source, class, vehicle and player ${fields.slice(0, 4).join('|')} not ${wanted.join('|')}`);
    }
  }
  const moved = refuels.reduce((sum, row) => sum + Number(row.fields[4]), 0);
  if (!(Number.isFinite(moved) && moved > 0 && Math.abs(moved - litres) <= 0.01)) failures.push(`${name}: refuel litres ${moved} not ${litres}`);
  return failures;
}

function medicalFailures(rows, phases, names = ['before', 'during', 'after']) {
  const failures = [];
  for (const name of names) {
    if (!phases[name]) failures.push(`${name}: phase not logged`);
    else failures.push(...phaseFailures(rows, name, phases[name], phases));
  }
  return failures;
}

function refuelRows(rows, sink) {
  return rows.filter(row => row.kind === 46 && String(row.fields[2]) === String(sink));
}

function fillLitres(flow, aceRate, cargoRate, container, added) {
  const rate = container ? Number(cargoRate) : (Number(flow) >= 0 ? Number(flow) * Number(aceRate) : Number(aceRate));
  return Math.max(0, rate + Number(added));
}

function identityOf(item, sink) {
  return [item.source, item.sourceClass, sink, item.player].map(String).join('|');
}

function checkRows(failures, name, sink, expected) {
  const all = refuelRows(failures.rows, sink);
  const wanted = expected.map(item => identityOf(item, sink));
  const seen = new Set();
  for (const row of all) {
    const fields = row.fields.map(String);
    const key = fields.join('|');
    if (fields.length < 5) failures.list.push(`${name}: row ${key} has ${fields.length} fields not 5`);
    if (!Number.isFinite(Number(fields[4]))) failures.list.push(`${name}: litres ${fields[4]} not finite`);
    if (seen.has(key)) failures.list.push(`${name}: duplicated ${key}`);
    seen.add(key);
    const identity = fields.slice(0, 4).join('|');
    if (!wanted.includes(identity)) failures.list.push(`${name}: identity ${identity} not ${wanted.join(' or ')}`);
  }
  for (const item of expected) {
    const identity = identityOf(item, sink);
    const mine = all.filter(row => row.fields.slice(0, 4).map(String).join('|') === identity);
    const total = mine.reduce((sum, row) => sum + Number(row.fields[4]), 0);
    if (!mine.length || !Number.isFinite(total) || Math.abs(total - Number(item.litres)) > 0.01) {
      failures.list.push(`${name}: litres ${mine.length && Number.isFinite(total) ? total : 'none'} not ${item.litres} for ${item.player || 'empty'} on ${sink}`);
    }
  }
}

function caseFailures(rows, cases, required = []) {
  const failures = { rows, list: [] };
  for (const name of required) {
    if (!Object.prototype.hasOwnProperty.call(cases, name)) failures.list.push(`${name}: case not logged`);
  }
  const value = name => cases[name];
  if (value('transfer')) {
    const [source, sourceClass, sink, player, litres] = value('transfer');
    checkRows(failures, 'transfer', sink, [{ source, sourceClass, player, litres }]);
  }
  if (value('fill')) {
    const [source, sourceClass, sink, player, flow, aceRate, cargoRate, container, added] = value('fill');
    checkRows(failures, 'fill', sink, [{
      source, sourceClass, player, litres: fillLitres(flow, aceRate, cargoRate, container, added),
    }]);
  }
  if (value('two-nozzles')) {
    const [leftSource, leftClass, sink, leftPlayer, leftLitres, rightSource, rightClass, rightPlayer, rightLitres] = value('two-nozzles');
    checkRows(failures, 'two-nozzles', sink, [
      { source: leftSource, sourceClass: leftClass, player: leftPlayer, litres: leftLitres },
      { source: rightSource, sourceClass: rightClass, player: rightPlayer, litres: rightLitres },
    ]);
  }
  if (value('player-change')) {
    const [source, sourceClass, sink, first, firstLitres, second, secondLitres] = value('player-change');
    checkRows(failures, 'player-change', sink, [
      { source, sourceClass, player: first, litres: firstLitres },
      { source, sourceClass, player: second, litres: secondLitres },
    ]);
  }
  if (value('stale')) {
    const [source, sourceClass, sink, player, litres, handler, elapsed] = value('stale');
    if (handler !== -1) failures.list.push(`stale: handler ${handler} not -1`);
    if (!(elapsed <= 6)) failures.list.push(`stale: elapsed ${elapsed} over 6 s`);
    checkRows(failures, 'stale', sink, [{ source, sourceClass, player, litres }]);
  }
  if (value('late-player')) {
    const [source, sourceClass, sink, player, litres] = value('late-player');
    checkRows(failures, 'late-player', sink, [{ source, sourceClass, player, litres }]);
  }
  return failures.list;
}

function extraRefuelFailures(rows, phases, cases) {
  const known = new Set();
  for (const phase of Object.values(phases || {})) {
    if (phase && phase.car) known.add(String(phase.car));
  }
  for (const value of Object.values(cases || {})) {
    if (Array.isArray(value) && value.length > 2) known.add(String(value[2]));
  }
  return rows
    .filter(row => row.kind === 46 && !known.has(String(row.fields[2])))
    .map(row => `extra kind 46 ${row.fields.join('|')}`);
}

module.exports = { phasesFrom, medicalFailures, casesFrom, caseFailures, extraRefuelFailures, REFUEL_CASES, fillLitres };
