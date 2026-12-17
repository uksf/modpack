const PHASE = /\[LCMED\] \(capture\) INFO: phase (\w+) (\[.*\])\s*$/;
const CASE = /\[LCMED\] \(capture\) INFO: case (\S+) (\[.*\])\s*$/;
const AREA_KINDS = [7, 8, 15, 44, 45, 46];
const REFUEL_CASES = [
  'vehicle-fill', 'container-fill', 'partial', 'ratio-partial', 'server-user', 'started-user',
  'later-user', 'no-user', 'two-nozzles', 'disconnect', 'sink-dead', 'area-off', 'capture-stop', 'stuck',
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
  const refuel = refuels[0]?.fields ?? [];
  expect('refuel rows', refuels.length, 1);
  expect('refuel source, class, vehicle and player', refuel.slice(0, 4), [truck, truckClass, car, medic]);
  const moved = Number(refuel[4]);
  if (!(moved > 0 && Math.abs(moved - litres) <= 0.5)) failures.push(`${name}: refuel litres ${refuel[4]} not ${litres}`);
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

function oneRefuel(failures, name, sink, litres, player) {
  const found = refuelRows(failures.rows, sink);
  if (found.length !== 1) {
    failures.list.push(`${name}: ${found.length} refuel rows for ${sink} (${found.map(row => row.fields.join('|')).join(', ')}), not 1`);
    return;
  }
  const fields = found[0].fields.map(String);
  if (Number(fields[4]) !== litres) failures.list.push(`${name}: litres ${fields[4]} not ${litres} for ${sink}`);
  if (player !== undefined && fields[3] !== String(player)) failures.list.push(`${name}: player ${fields[3]} not ${player} for ${sink}`);
}

function caseFailures(rows, cases, required = []) {
  const failures = { rows, list: [] };
  for (const name of required) {
    if (!Object.prototype.hasOwnProperty.call(cases, name)) failures.list.push(`${name}: case not logged`);
  }
  const value = name => cases[name];
  if (value('vehicle-fill')) oneRefuel(failures, 'vehicle-fill', value('vehicle-fill')[0], 10, '');
  if (value('container-fill')) oneRefuel(failures, 'container-fill', value('container-fill')[0], 10, '');
  if (value('partial')) oneRefuel(failures, 'partial', value('partial')[0], 4, '');
  if (value('ratio-partial')) oneRefuel(failures, 'ratio-partial', value('ratio-partial')[0], 4, '');
  if (value('server-user')) oneRefuel(failures, 'server-user', value('server-user')[0], 2, value('server-user')[1]);
  if (value('started-user')) oneRefuel(failures, 'started-user', value('started-user')[0], 1, value('started-user')[1]);
  if (value('later-user')) oneRefuel(failures, 'later-user', value('later-user')[0], 7, value('later-user')[1]);
  if (value('no-user')) oneRefuel(failures, 'no-user', value('no-user')[0], 1, '');
  if (value('two-nozzles')) {
    oneRefuel(failures, 'two-nozzles', value('two-nozzles')[0], 3, '');
    oneRefuel(failures, 'two-nozzles', value('two-nozzles')[1], 4, '');
  }
  if (value('disconnect')) oneRefuel(failures, 'disconnect', value('disconnect')[0], 2, '');
  if (value('sink-dead')) oneRefuel(failures, 'sink-dead', value('sink-dead')[0], 2, '');
  if (value('area-off')) {
    const [sink, before, after] = value('area-off');
    if (!(before >= 0)) failures.list.push(`area-off: handler ${before} was not running`);
    if (after !== -1) failures.list.push(`area-off: handler ${after} not -1`);
    oneRefuel(failures, 'area-off', sink, 2, '');
  }
  if (value('capture-stop')) {
    const [sink, before, after] = value('capture-stop');
    if (!(before >= 0)) failures.list.push(`capture-stop: handler ${before} was not running`);
    if (after !== -1) failures.list.push(`capture-stop: handler ${after} not -1`);
    oneRefuel(failures, 'capture-stop', sink, 3, '');
  }
  if (value('stuck')) {
    const [sink, handler] = value('stuck');
    if (handler !== -1) failures.list.push(`stuck: handler ${handler} not -1`);
    oneRefuel(failures, 'stuck', sink, 1, '');
  }
  return failures.list;
}

module.exports = { phasesFrom, medicalFailures, casesFrom, caseFailures, REFUEL_CASES };
