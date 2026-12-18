const PHASE = /\[LCMED\] \(capture\) INFO: phase (\w+) (\[.*\])\s*$/;
const CASE = /\[LCMED\] \(capture\) INFO: case (\S+) (\[.*\])\s*$/;
const AREA_KINDS = [7, 8, 15, 44, 45, 46];
const REFUEL_CASES = [
  'vehicle-fill', 'container-fill', 'partial', 'ratio-partial', 'server-user', 'started-user',
  'later-user', 'no-user', 'two-nozzles', 'disconnect', 'sink-dead', 'area-off', 'capture-stop', 'stuck',
  'delayed', 'same-pair', 'same-flush', 'tank-pair', 'tank-flush', 'restart', 'reuse', 'reuse-swept', 'dust', 'end-arg',
];

function phasesFrom(lines) {
  const phases = {};
  for (const line of lines) {
    const match = PHASE.exec(line);
    if (!match) continue;
    const values = JSON.parse(match[2]);
    const [medic, patient, truck, truckClass, car, litres, arrested, revived, filled] = values;
    const phase = { medic, patient, truck, truckClass, car, litres, arrested, revived };
    if (values.length > 8) phase.filled = filled;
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
  const wanted = [truck, truckClass, car, medic];
  if (!refuels.length) {
    failures.push(`${name}: refuel rows 0 not 1`);
    failures.push(`${name}: refuel source, class, vehicle and player [] not ${JSON.stringify(wanted)}`);
    failures.push(`${name}: refuel litres undefined not ${litres}`);
    return failures;
  }
  const bad = refuels.find(row => row.fields.slice(0, 4).join('|') !== wanted.join('|'));
  if (bad) failures.push(`${name}: refuel source, class, vehicle and player ${bad.fields.slice(0, 4).join('|')} not ${wanted.join('|')}`);
  const moved = refuels.reduce((sum, row) => sum + Number(row.fields[4]), 0);
  if (!(moved > 0 && Math.abs(moved - litres) <= 0.5)) failures.push(`${name}: refuel litres ${moved} not ${litres}`);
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

function sumOf(rows) {
  return rows.reduce((sum, row) => sum + Number(row.fields[4]), 0);
}

function sharedPair(failures, name, values) {
  const check = (sink, left, right) => {
    sumRefuel(failures, name, sink, 3, left);
    sumRefuel(failures, name, sink, 4, right);
  };
  check(values[0], values[1], values[2]);
  if (values.length >= 6) check(values[3], values[4], values[5]);
}

function sumRefuel(failures, name, sink, litres, player) {
  const all = refuelRows(failures.rows, sink);
  const mine = player === undefined ? all : all.filter(row => String(row.fields[3]) === String(player));
  const total = sumOf(mine);
  const allTotal = sumOf(all);
  if (player !== undefined && all.length && Math.abs(total - litres) > 0.001 && Math.abs(allTotal - litres) <= 0.001) {
    failures.list.push(`${name}: player ${all.map(row => row.fields[3]).join(',')} not ${player} for ${sink}`);
    return;
  }
  if (Math.abs(total - litres) > 0.001) failures.list.push(`${name}: litres ${total} not ${litres} for ${sink}`);
}

function caseFailures(rows, cases, required = []) {
  const failures = { rows, list: [] };
  for (const name of required) {
    if (!Object.prototype.hasOwnProperty.call(cases, name)) failures.list.push(`${name}: case not logged`);
  }
  const value = name => cases[name];
  if (value('vehicle-fill')) sumRefuel(failures, 'vehicle-fill', value('vehicle-fill')[0], 10, '');
  if (value('container-fill')) sumRefuel(failures, 'container-fill', value('container-fill')[0], 10, '');
  if (value('partial')) sumRefuel(failures, 'partial', value('partial')[0], 4, '');
  if (value('ratio-partial')) sumRefuel(failures, 'ratio-partial', value('ratio-partial')[0], 4, '');
  if (value('server-user')) sumRefuel(failures, 'server-user', value('server-user')[0], 2, value('server-user')[1]);
  if (value('started-user')) sumRefuel(failures, 'started-user', value('started-user')[0], 1, value('started-user')[1]);
  if (value('later-user')) {
    const [sink, first, second] = value('later-user');
    sumRefuel(failures, 'later-user', sink, 7, first);
    sumRefuel(failures, 'later-user', sink, 2, second);
  }
  if (value('no-user')) sumRefuel(failures, 'no-user', value('no-user')[0], 1, '');
  if (value('two-nozzles')) {
    sumRefuel(failures, 'two-nozzles', value('two-nozzles')[0], 3, '');
    sumRefuel(failures, 'two-nozzles', value('two-nozzles')[1], 4, '');
  }
  if (value('disconnect')) sumRefuel(failures, 'disconnect', value('disconnect')[0], 2, '');
  if (value('sink-dead')) sumRefuel(failures, 'sink-dead', value('sink-dead')[0], 2, '');
  if (value('area-off')) {
    const [sink, before, after] = value('area-off');
    if (!(before >= 0)) failures.list.push(`area-off: handler ${before} was not running`);
    if (after !== -1) failures.list.push(`area-off: handler ${after} not -1`);
    sumRefuel(failures, 'area-off', sink, 2, '');
  }
  if (value('capture-stop')) {
    const [sink, before, after] = value('capture-stop');
    if (!(before >= 0)) failures.list.push(`capture-stop: handler ${before} was not running`);
    if (after !== -1) failures.list.push(`capture-stop: handler ${after} not -1`);
    sumRefuel(failures, 'capture-stop', sink, 3, '');
  }
  if (value('stuck')) {
    const [sink, handler] = value('stuck');
    if (handler !== -1) failures.list.push(`stuck: handler ${handler} not -1`);
    sumRefuel(failures, 'stuck', sink, 1, '');
  }
  if (value('delayed')) {
    const [sink, open] = value('delayed');
    if (open !== 2) failures.list.push(`delayed: open litres ${open} not 2`);
    sumRefuel(failures, 'delayed', sink, 5, '');
  }
  if (value('same-pair')) sharedPair(failures, 'same-pair', value('same-pair'));
  if (value('same-flush')) sharedPair(failures, 'same-flush', value('same-flush'));
  if (value('tank-pair')) sharedPair(failures, 'tank-pair', value('tank-pair'));
  if (value('tank-flush')) sharedPair(failures, 'tank-flush', value('tank-flush'));
  if (value('restart')) {
    const [sink, first, second] = value('restart');
    sumRefuel(failures, 'restart', sink, 3, first);
    sumRefuel(failures, 'restart', sink, 2, second);
  }
  if (value('reuse')) {
    const [first, second] = value('reuse');
    sumRefuel(failures, 'reuse', first, 3, '');
    sumRefuel(failures, 'reuse', second, 4, '');
  }
  if (value('reuse-swept')) {
    const [first, second] = value('reuse-swept');
    sumRefuel(failures, 'reuse-swept', first, 3, '');
    sumRefuel(failures, 'reuse-swept', second, 4, '');
  }
  if (value('dust')) {
    const found = refuelRows(failures.rows, value('dust')[0]);
    if (!found.length) failures.list.push(`dust: no row for ${value('dust')[0]}`);
    else if (sumOf(found) !== 0) failures.list.push(`dust: litres ${sumOf(found)} not 0`);
  }
  if (value('end-arg')) {
    const [sink, kept] = value('end-arg');
    if (!(kept > 0)) failures.list.push(`end-arg: open entries ${kept} after a non-zero check`);
    sumRefuel(failures, 'end-arg', sink, 1, '');
  }
  return failures.list;
}

module.exports = { phasesFrom, medicalFailures, casesFrom, caseFailures, REFUEL_CASES };
