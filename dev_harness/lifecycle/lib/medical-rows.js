const { consumeKind46 } = require('./kind46');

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
    if (values.length > 10) phase.tick = Number(values[10]);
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

function phaseFailures(rows, name, phase, phases, options = {}) {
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
  if (name === 'failed' || options.refuel === false) return failures;
  const refuels = mine.filter(row => row.kind === 46);
  const wanted = [truck, truckClass, car, phase.player || ''];
  if (!refuels.length) {
    failures.push(`${name}: refuel rows 0 not 1`);
    failures.push(`${name}: refuel source, class, vehicle and player [] not ${JSON.stringify(wanted)}`);
    failures.push(`${name}: refuel litres undefined not ${litres}`);
    return failures;
  }
  const tolerance = Number(phase.tick) > 0 ? Number(phase.tick) : 0.01;
  failures.push(...consumeKind46(mine, [{
    name,
    source: truck,
    sourceClass: truckClass,
    sink: car,
    player: phase.player || '',
    litres,
    tolerance,
    mode: 'row',
  }]));
  return failures;
}

function medicalFailures(rows, phases, names = ['before', 'during', 'after'], options = {}) {
  const failures = [];
  for (const name of names) {
    if (!phases[name]) failures.push(`${name}: phase not logged`);
    else failures.push(...phaseFailures(rows, name, phases[name], phases, options));
  }
  return failures;
}

function fillLitres(flow, aceRate, cargoRate, container, added) {
  const rate = container ? Number(cargoRate) : (Number(flow) >= 0 ? Number(flow) * Number(aceRate) : Number(aceRate));
  return Math.max(0, rate + Number(added));
}

function specOf(name, source, sourceClass, sink, player, litres) {
  return { name, source, sourceClass, sink, player, litres, tolerance: 0.01, mode: 'row' };
}

function caseFailures(rows, cases, required = []) {
  const failures = [];
  for (const name of required) {
    if (!Object.prototype.hasOwnProperty.call(cases, name)) failures.push(`${name}: case not logged`);
  }
  const value = name => cases[name];
  const specs = [];
  if (value('transfer')) {
    const [source, sourceClass, sink, player, litres] = value('transfer');
    specs.push(specOf('transfer', source, sourceClass, sink, player, litres));
  }
  if (value('fill')) {
    const [source, sourceClass, sink, player, flow, aceRate, cargoRate, container, added] = value('fill');
    specs.push(specOf('fill', source, sourceClass, sink, player, fillLitres(flow, aceRate, cargoRate, container, added)));
  }
  if (value('two-nozzles')) {
    const [leftSource, leftClass, sink, leftPlayer, leftLitres, rightSource, rightClass, rightPlayer, rightLitres] = value('two-nozzles');
    specs.push(specOf('two-nozzles', leftSource, leftClass, sink, leftPlayer, leftLitres));
    specs.push(specOf('two-nozzles', rightSource, rightClass, sink, rightPlayer, rightLitres));
  }
  if (value('player-change')) {
    const [source, sourceClass, sink, first, firstLitres, second, secondLitres] = value('player-change');
    specs.push(specOf('player-change', source, sourceClass, sink, first, firstLitres));
    specs.push(specOf('player-change', source, sourceClass, sink, second, secondLitres));
  }
  if (value('stale')) {
    const [source, sourceClass, sink, player, litres, handler, elapsed] = value('stale');
    if (handler !== -1) failures.push(`stale: handler ${handler} not -1`);
    if (!(elapsed <= 6)) failures.push(`stale: elapsed ${elapsed} over 6 s`);
    specs.push(specOf('stale', source, sourceClass, sink, player, litres));
  }
  if (value('late-player')) {
    const [source, sourceClass, sink, player, litres] = value('late-player');
    specs.push(specOf('late-player', source, sourceClass, sink, player, litres));
  }
  failures.push(...consumeKind46(rows, specs));
  return failures;
}

function markerIndex(rows, area, state, after = -1) {
  return rows.findIndex((row, index) => index > after && row.kind === 42 && String(row.fields[0]) === area && String(row.fields[1]) === state);
}

function lastOnBefore(rows, before) {
  let found = -1;
  for (let index = 0; index < before; index += 1) {
    const row = rows[index];
    if (row && row.kind === 42 && String(row.fields[1]) === '1') found = index;
  }
  return found;
}

function nextOffExcept(rows, after, area) {
  for (let index = after + 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (row && row.kind === 42 && String(row.fields[1]) === '0' && String(row.fields[0]) !== area) return index;
  }
  return rows.length;
}

function clientRefuelFailures(clientRows, phases, cases, serverRows = []) {
  const failures = [];
  const specs = [];
  const sinks = new Set();
  const end = clientRows.length;
  const logisticsOff = markerIndex(clientRows, 'logistics', '0');
  const logisticsOn = markerIndex(clientRows, 'logistics', '1', logisticsOff);
  const globalOff = markerIndex(clientRows, 'all', '0');
  const phaseEnd = logisticsOff >= 0 ? logisticsOff : end;
  const afterStart = logisticsOn >= 0 ? logisticsOn + 1 : 0;
  const afterEnd = globalOff > afterStart ? globalOff : end;
  for (const name of ['before', 'full', 'after']) {
    const phase = phases[name];
    if (!phase || phase.player === undefined) continue;
    sinks.add(String(phase.car));
    specs.push({
      name,
      source: phase.truck,
      sourceClass: phase.truckClass,
      sink: phase.car,
      player: phase.player,
      litres: phase.litres,
      tolerance: Number(phase.tick) > 0 ? Number(phase.tick) : 0.01,
      from: name === 'after' ? afterStart : 0,
      to: name === 'after' ? afterEnd : phaseEnd,
      mode: 'sum',
      count: Number.isInteger(phase.count) && phase.count > 0 ? phase.count : 1,
    });
  }
  for (const name of ['client-logistics', 'client-pause']) {
    const value = cases[name];
    if (!value) {
      failures.push(`${name}: case not logged`);
      continue;
    }
    const [source, sourceClass, sink, player, pre, post, gap, area, tick] = value;
    sinks.add(String(sink));
    const off = markerIndex(clientRows, area, '0');
    const on = markerIndex(clientRows, area, '1', off);
    if (off < 0 || on < 0) {
      failures.push(`${name}: no ${area} off between the refuel rows`);
      continue;
    }
    const between = clientRows.slice(off + 1, on).filter(row => row.kind === 46 && String(row.fields[2]) === String(sink));
    if (between.length) failures.push(`${name}: kind 46 in the off window: ${between[0].fields.join('|')}`);
    const tolerance = Number(tick) > 0 ? Number(tick) : 0.01;
    if (!(Number(gap) > tolerance)) failures.push(`${name}: gap ${gap} not over one tick of ${tolerance}`);
    const started = lastOnBefore(clientRows, off);
    specs.push({
      name: `${name} pre`, source, sourceClass, sink, player, litres: pre, tolerance,
      from: started < 0 ? 0 : started + 1, to: off, mode: 'sum', count: 1,
    });
    specs.push({
      name: `${name} post`, source, sourceClass, sink, player, litres: post, tolerance,
      from: on + 1, to: nextOffExcept(clientRows, on, area), mode: 'sum', count: 1,
    });
  }
  if (phases.during && phases.during.car) sinks.add(String(phases.during.car));
  failures.push(...consumeKind46(clientRows, specs));
  for (const row of serverRows) {
    if (row.kind === 46 && sinks.has(String(row.fields[2]))) failures.push(`server copy ${row.fields.join('|')}`);
  }
  return failures;
}

function extraRefuelFailures(rows, phases, cases) {
  const known = new Set();
  for (const [name, phase] of Object.entries(phases || {})) {
    if (name === 'during') continue;
    if (phase && phase.car) known.add(String(phase.car));
  }
  for (const value of Object.values(cases || {})) {
    if (Array.isArray(value) && value.length > 2) known.add(String(value[2]));
  }
  const during = phases && phases.during && String(phases.during.car);
  return rows
    .filter(row => row.kind === 46 && (!known.has(String(row.fields[2])) || String(row.fields[2]) === during))
    .map(row => `extra kind 46 ${row.fields.join('|')}`);
}

module.exports = {
  phasesFrom, medicalFailures, casesFrom, caseFailures, extraRefuelFailures, clientRefuelFailures, REFUEL_CASES, fillLitres,
};
