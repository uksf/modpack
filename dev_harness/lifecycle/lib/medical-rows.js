const PHASE = /\[LCMED\] \(capture\) INFO: phase (\w+) (\[.*\])\s*$/;
const AREA_KINDS = [7, 8, 15, 44, 45, 46];

function phasesFrom(lines) {
  const phases = {};
  for (const line of lines) {
    const match = PHASE.exec(line);
    if (!match) continue;
    const [medic, patient, truck, truckClass, car, litres, arrested, revived] = JSON.parse(match[2]);
    phases[match[1]] = { medic, patient, truck, truckClass, car, litres, arrested, revived };
  }
  return phases;
}

function phaseFailures(rows, name, phase) {
  const failures = [];
  const { medic, patient, truck, truckClass, car, litres } = phase;
  const ids = [medic, patient, truck, car];
  const mine = rows.filter(row => AREA_KINDS.includes(row.kind) && row.fields.some(field => ids.includes(field)));
  const text = kind => mine.filter(row => row.kind === kind).map(row => row.fields.map(String).join('|'));
  if (!phase.arrested || !phase.revived) failures.push(`${name}: setup arrested ${phase.arrested} revived ${phase.revived}`);
  if (name === 'during') {
    if (mine.length) failures.push(`during: kind ${mine[0].kind} written while off: ${mine[0].fields.join('|')}`);
    return failures;
  }
  const expect = (label, got, wanted) => {
    if (JSON.stringify(got) !== JSON.stringify(wanted)) failures.push(`${name}: ${label} ${JSON.stringify(got)} not ${JSON.stringify(wanted)}`);
  };
  expect('treatments', text(44), [
    `${medic}|${patient}|leftarm|BasicBandage|ACE_fieldDressing|1`,
    `${medic}|${patient}|leftleg|Splint|ACE_splint|0`,
    `${medic}|${patient}|body|CPR||1`,
  ]);
  expect('CPR results', text(45), [`${medic}|${patient}|1`]);
  expect('cardiac arrest', text(8), [`${patient}|1`, `${patient}|0`]);
  expect('unconscious', [...new Set(text(7))], [`${patient}|1`]);
  const refuels = mine.filter(row => row.kind === 46);
  const refuel = refuels[0]?.fields ?? [];
  expect('refuel rows', refuels.length, 1);
  expect('refuel source, class, vehicle and player', refuel.slice(0, 4), [truck, truckClass, car, medic]);
  const moved = Number(refuel[4]);
  if (!(moved > 0 && Math.abs(moved - litres) <= 0.5)) failures.push(`${name}: refuel litres ${refuel[4]} not ${litres}`);
  return failures;
}

function medicalFailures(rows, phases) {
  const failures = [];
  for (const name of ['before', 'during', 'after']) {
    if (!phases[name]) failures.push(`${name}: phase not logged`);
    else failures.push(...phaseFailures(rows, name, phases[name]));
  }
  return failures;
}

module.exports = { phasesFrom, medicalFailures };
