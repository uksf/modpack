const { wireHundredths } = require('./kind46');

const PHASE_STEPS = ['before', 'full', 'after'];
const SPAN_AREA = { 'client-logistics': 'logistics', 'client-pause': 'all' };
const PLAYER = /^[1-9]\d*:\d+$/;
const OFF_AREAS = ['all', 'logistics'];

const text = row => (row.fields || []).map(String).join('|');
const cents = value => Math.round(Number(value) * 100);
const markers = (rows, area, state) => rows.flatMap((row, index) => (
  row.kind === 42 && String(row.fields[0]) === area && String(row.fields[1]) === state ? [index] : []
));

function offRows(rows) {
  const off = { all: false, logistics: false };
  const blocked = [];
  rows.forEach((row, index) => {
    const area = String((row.fields || [])[0]);
    if (row.kind === 42 && OFF_AREAS.includes(area)) {
      off[area] = String(row.fields[1]) === '0';
      return;
    }
    if (row.kind !== 46) return;
    const closed = OFF_AREAS.filter(name => off[name]);
    if (closed.length) blocked.push({ index, areas: closed.join(' and '), row });
  });
  return blocked;
}

function offPeriodFailures(rows, producerId) {
  return offRows(rows).map(item => `producer ${producerId}: kind 46 while ${item.areas} off: ${text(item.row)}`);
}

function stepOf(name, source, sourceClass, sink, player, tick, ack, expected, area) {
  const evidence = [];
  if (!PLAYER.test(String(player ?? ''))) evidence.push(`${name}: player ${player} missing`);
  const finiteTick = typeof tick === 'number' && Number.isFinite(tick) && tick > 0;
  if (!finiteTick) evidence.push(`${name}: tick ${tick} not a positive number`);
  let unmoved = false;
  for (const [part, litres] of Object.entries(expected)) {
    if (!(typeof litres === 'number' && Number.isFinite(litres))) evidence.push(`${name}: measured ${part} litres ${litres} not finite`);
    else if (litres < 0) evidence.push(`${name}: measured ${part} litres ${litres} negative`);
    else if ((name === 'before' || name === 'after') && finiteTick && !(litres > tick)) unmoved = true;
  }
  if (ack !== 'ok') evidence.push(`${name}: marker acknowledgement ${ack ?? 'missing'}`);
  const sums = Object.fromEntries(Object.keys(expected).map(part => [part, 0]));
  return {
    name,
    identity: [source, sourceClass, sink, player].map(String).join('|'),
    tick,
    ack,
    expected,
    sums,
    area,
    evidence,
    unmoved,
    beforeRows: 0,
    afterRows: 0,
  };
}

function stepsFrom(phases, cases, failures) {
  const steps = [];
  for (const name of PHASE_STEPS) {
    const phase = (phases || {})[name];
    if (!phase) failures.push(`${name}: step not logged`);
    else steps.push(stepOf(name, phase.truck, phase.truckClass, phase.car, phase.player, phase.tick, phase.ack, { all: phase.litres }));
  }
  for (const name of Object.keys(SPAN_AREA)) {
    const value = (cases || {})[name];
    if (!Array.isArray(value)) {
      failures.push(`${name}: step not logged`);
      continue;
    }
    const [source, sourceClass, sink, player, moved, tick, ack] = value;
    steps.push(stepOf(name, source, sourceClass, sink, player, tick, ack, { moved }, SPAN_AREA[name]));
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
  if (index < step.off) return 'before';
  if (index > step.on) return 'after';
  return null;
}

function stepFailures(rows, phases, cases, producerId) {
  const closed = offRows(rows);
  const failures = closed.map(item => `producer ${producerId}: kind 46 while ${item.areas} off: ${text(item.row)}`);
  const blocked = new Set(closed.map(item => item.index));
  const logged = stepsFrom(phases, cases, failures);
  const steps = logged.filter(step => locate(rows, step, failures)).sort((left, right) => left.start - right.start);
  steps.forEach((step, index) => {
    const previous = steps[index - 1];
    if (previous && step.start < previous.stop) failures.push(`${step.name}: overlaps ${previous.name}`);
  });
  rows.forEach((row, index) => {
    if (row.kind !== 46 || blocked.has(index)) return;
    const step = steps.find(candidate => index > candidate.start && index < candidate.stop);
    if (!step) return failures.push(`producer ${producerId}: kind 46 outside every step: ${text(row)}`);
    if (step.evidence.length) return undefined;
    const part = partOf(step, index);
    if (!part) return undefined;
    const fields = row.fields.map(String);
    if (fields.length !== 5 || fields.slice(0, 4).join('|') !== step.identity || !(Number(fields[4]) > 0)) {
      return failures.push(`${step.name}: kind 46 ${text(row)} not a positive row for ${step.identity}`);
    }
    const amount = wireHundredths(fields[4]);
    if (amount === null) return failures.push(`${step.name}: kind 46 ${text(row)} not a whole number of hundredths`);
    if (part === 'before') step.beforeRows += 1;
    if (part === 'after') step.afterRows += 1;
    step.sums[step.area ? 'moved' : part] += amount;
    return undefined;
  });
  for (const step of logged) {
    if (step.unmoved) {
      const inside = step.start === undefined ? 0 : rows.filter((row, index) => row.kind === 46 && index > step.start && index < step.stop).length;
      step.evidence.push(inside === 0
        ? `${step.name}: no movement and no kind 46 rows`
        : `${step.name}: measured all litres ${step.expected.all} not beyond one ${step.tick} L tick`);
    }
    failures.push(...step.evidence);
    if (step.evidence.length || step.start === undefined) continue;
    if (step.area) {
      if (step.beforeRows < 1) failures.push(`${step.name}: no positive row before off`);
      if (step.afterRows < 1) failures.push(`${step.name}: no positive row after on`);
      if (step.sums.moved > cents(step.expected.moved) + cents(step.tick)) {
        failures.push(`${step.name}: litres ${step.sums.moved / 100} over ${step.expected.moved} within one ${step.tick} L tick for ${step.identity}`);
      }
      continue;
    }
    const litres = step.expected.all;
    if (Math.abs(step.sums.all - cents(litres)) <= cents(step.tick)) continue;
    failures.push(`${step.name}: litres ${step.sums.all / 100} not ${litres} within one ${step.tick} L tick for ${step.identity}`);
  }
  return failures;
}

function rowsByRig(rows, caseSources) {
  const isCase = row => row.kind === 46 && caseSources.has(String(row.fields[0]));
  return {
    caseRows: rows.filter(row => row.kind !== 46 || isCase(row)),
    stepRows: rows.filter(row => !isCase(row)),
  };
}

function refuelProducerFailures(producers, serverId, phases, cases, caseSources = new Set()) {
  const failures = [];
  for (const producer of producers || []) {
    const id = String(producer.producerId);
    const rows = producer.rawRows || [];
    if (id === String(serverId)) {
      const { caseRows, stepRows } = rowsByRig(rows, caseSources);
      failures.push(...stepFailures(stepRows, phases, cases, id), ...offPeriodFailures(caseRows, id));
      continue;
    }
    failures.push(...offPeriodFailures(rows, id));
    for (const row of rows) {
      if (row.kind === 46) failures.push(`producer ${id}: kind 46 away from the server: ${text(row)}`);
    }
  }
  return failures;
}

module.exports = { stepFailures, refuelProducerFailures, rowsByRig };
