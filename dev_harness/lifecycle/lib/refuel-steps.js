const PHASE_STEPS = ['before', 'full', 'after'];
const SPAN_STEPS = ['client-logistics', 'client-pause'];
const PLAYER = /^[1-9]\d*:\d+$/;

const text = row => (row.fields || []).map(String).join('|');
const cents = value => Math.round(Number(value) * 100);
const markers = (rows, area, state) => rows.flatMap((row, index) => (
  row.kind === 42 && String(row.fields[0]) === area && String(row.fields[1]) === state ? [index] : []
));

function stepOf(name, source, sourceClass, sink, player, tick, ack, expected, area) {
  const evidence = [];
  if (!PLAYER.test(String(player ?? ''))) evidence.push(`${name}: player ${player} missing`);
  if (!(typeof tick === 'number' && tick > 0)) evidence.push(`${name}: tick ${tick} not a positive number`);
  for (const [part, litres] of Object.entries(expected)) {
    if (!(typeof litres === 'number' && Number.isFinite(litres))) evidence.push(`${name}: measured ${part} litres ${litres} not finite`);
  }
  if (ack !== 'ok') evidence.push(`${name}: marker acknowledgement ${ack ?? 'missing'}`);
  const sums = Object.fromEntries(Object.keys(expected).map(part => [part, 0]));
  return { name, identity: [source, sourceClass, sink, player].map(String).join('|'), tick, ack, expected, sums, area, evidence };
}

function stepsFrom(phases, cases, failures) {
  const steps = [];
  for (const name of PHASE_STEPS) {
    const phase = (phases || {})[name];
    if (!phase) failures.push(`${name}: step not logged`);
    else steps.push(stepOf(name, phase.truck, phase.truckClass, phase.car, phase.player, phase.tick, phase.ack, { all: phase.litres }));
  }
  for (const name of SPAN_STEPS) {
    const value = (cases || {})[name];
    if (!Array.isArray(value)) {
      failures.push(`${name}: step not logged`);
      continue;
    }
    const [source, sourceClass, sink, player, pre, post, gap, area, tick, ack] = value;
    const step = stepOf(name, source, sourceClass, sink, player, tick, ack, { pre, post }, area);
    if (!(cents(gap) > cents(tick))) step.evidence.push(`${name}: gap ${gap} not over one tick of ${tick}`);
    steps.push(step);
  }
  return steps;
}

function locate(rows, step, failures) {
  const starts = markers(rows, `refuel:${step.name}`, 'start');
  const stops = markers(rows, `refuel:${step.name}`, 'stop');
  if (starts.length !== 1 || stops.length !== 1 || stops[0] < starts[0]) {
    failures.push(`${step.name}: markers start [${starts}] stop [${stops}] not one start before one stop`);
    return false;
  }
  [step.start, step.stop] = [starts[0], stops[0]];
  if (!step.area) return true;
  const inside = index => index > step.start && index < step.stop;
  const offs = markers(rows, step.area, '0').filter(inside);
  const ons = markers(rows, step.area, '1').filter(inside);
  if (offs.length !== 1 || ons.length !== 1 || ons[0] < offs[0]) {
    step.evidence.push(`${step.name}: ${step.area} off [${offs}] on [${ons}] not one off before one on inside the step`);
  }
  [step.off, step.on] = [offs[0], ons[0]];
  return true;
}

function partOf(step, index) {
  if (!step.area) return 'all';
  if (index < step.off) return 'pre';
  if (index > step.on) return 'post';
  return null;
}

function clientStepFailures(rows, phases, cases, producerId) {
  const failures = [];
  const logged = stepsFrom(phases, cases, failures);
  const steps = logged.filter(step => locate(rows, step, failures)).sort((left, right) => left.start - right.start);
  steps.forEach((step, index) => {
    const previous = steps[index - 1];
    if (previous && step.start < previous.stop) failures.push(`${step.name}: overlaps ${previous.name}`);
  });
  rows.forEach((row, index) => {
    if (row.kind !== 46) return;
    const step = steps.find(candidate => index > candidate.start && index < candidate.stop);
    if (!step) return failures.push(`producer ${producerId}: kind 46 outside every step: ${text(row)}`);
    if (step.evidence.length) return undefined;
    const part = partOf(step, index);
    if (!part) return failures.push(`${step.name}: kind 46 between ${step.area} off and on: ${text(row)}`);
    const fields = row.fields.map(String);
    if (fields.length !== 5 || fields.slice(0, 4).join('|') !== step.identity || !(Number(fields[4]) > 0)) {
      return failures.push(`${step.name}: kind 46 ${text(row)} not a positive row for ${step.identity}`);
    }
    step.sums[part] += cents(fields[4]);
    return undefined;
  });
  for (const step of logged) {
    failures.push(...step.evidence);
    if (step.evidence.length || step.start === undefined) continue;
    for (const [part, litres] of Object.entries(step.expected)) {
      if (Math.abs(step.sums[part] - cents(litres)) <= cents(step.tick)) continue;
      const label = part === 'all' ? step.name : `${step.name} ${part}`;
      failures.push(`${label}: litres ${step.sums[part] / 100} not ${litres} within one ${step.tick} L tick for ${step.identity}`);
    }
  }
  return failures;
}

function refuelProducerFailures(producers, clientId, phases, cases) {
  const failures = [];
  for (const producer of producers || []) {
    const id = String(producer.producerId);
    const rows = producer.rawRows || [];
    if (id === '1') continue;
    if (id === String(clientId)) {
      failures.push(...clientStepFailures(rows, phases, cases, id));
      continue;
    }
    for (const row of rows) {
      if (row.kind === 46) failures.push(`producer ${id}: kind 46 with no fixture step: ${text(row)}`);
    }
  }
  return failures;
}

module.exports = { clientStepFailures, refuelProducerFailures };
