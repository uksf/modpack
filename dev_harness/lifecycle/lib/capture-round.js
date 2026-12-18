const { consumeKind46 } = require('./kind46');

function areaRows(rows, area, state) {
  return rows
    .map((row, index) => ({ row, index }))
    .filter(item => item.row.kind === 42 && item.row.fields[0] === area && item.row.fields[1] === state);
}

function refuelRows(rows, sink) {
  return rows
    .map((row, index) => ({ row, index }))
    .filter(item => item.row.kind === 46 && String(item.row.fields[2]) === String(sink));
}

function litresOf(row) {
  return Number(row.fields[4]);
}

function refuelIntervalFailures(rows, interval) {
  const failures = [];
  const name = interval.name;
  const found = refuelRows(rows, interval.sink);
  const off = areaRows(rows, interval.area, '0').find(item => found.some(row => row.index < item.index));
  const on = off && areaRows(rows, interval.area, '1').find(item => item.index > off.index);
  if (!off || !on || !found.some(row => row.index > on.index)) {
    failures.push(`${name}: no ${interval.area} off between the refuel rows`);
    return failures;
  }
  const between = rows.slice(off.index + 1, on.index).filter(row => row.kind === 46 && String(row.fields[2]) === String(interval.sink));
  if (between.length) failures.push(`${name}: kind 46 after ${interval.area} off and before on: ${between[0].fields.join('|')}`);
  const common = {
    source: interval.source,
    sourceClass: interval.sourceClass,
    sink: interval.sink,
    player: interval.player,
    tolerance: 0.01,
    mode: 'row',
  };
  const own = rows.map(row => row.kind === 46 && String(row.fields[2]) !== String(interval.sink) ? { kind: 0, fields: [] } : row);
  failures.push(...consumeKind46(own, [
    { ...common, name: `${name} pre`, litres: interval.pre, to: off.index },
    { ...common, name: `${name} post`, litres: interval.post, from: on.index + 1 },
  ]));
  const post = found.filter(item => item.index > on.index).reduce((sum, item) => sum + litresOf(item.row), 0);
  if (Number.isFinite(post) && Math.abs(post - (interval.post + interval.gap)) <= 0.01) {
    failures.push(`${name}: post-on litres ${post} include the ${interval.gap} gap`);
  }
  return failures;
}

function states(rows, area) {
  return rows.filter(row => row.kind === 42 && row.fields[0] === area).map(row => row.fields[1]);
}

function joinHoldFailures(rows) {
  const failures = [];
  const medical = states(rows, 'medical');
  const logistics = states(rows, 'logistics');
  if (medical.join(',') !== '0,1') failures.push(`hold: medical ${JSON.stringify(medical)} not ["0","1"]`);
  if (logistics.join(',') !== '0') failures.push(`hold: logistics ${JSON.stringify(logistics)} not ["0"]`);
  if (rows.some(row => row.kind === 42 && row.fields[0] === 'all' && row.fields[1] === '1')) failures.push('hold: resumed');
  if (!rows.some(row => row.kind === 42 && row.fields[0] === 'all' && row.fields[1] === '0')) failures.push('hold: no all off');
  const medicalOff = rows.findIndex(row => row.kind === 42 && row.fields[0] === 'medical' && row.fields[1] === '0');
  const medicalOn = rows.findIndex(row => row.kind === 42 && row.fields[0] === 'medical' && row.fields[1] === '1');
  if (medicalOff < 0 || medicalOn < medicalOff) failures.push(`hold: medical off ${medicalOff} on ${medicalOn}`);
  return failures;
}

function joinResumeFailures(rows) {
  const failures = [];
  const pause = rows.findIndex(row => row.kind === 42 && row.fields[0] === 'all' && row.fields[1] === '0');
  const resume = rows.findIndex(row => row.kind === 42 && row.fields[0] === 'all' && row.fields[1] === '1');
  if (pause < 0 || resume < pause) {
    failures.push(`resume: all off ${pause} on ${resume}`);
    return failures;
  }
  for (const area of ['medical', 'logistics']) {
    const off = rows.findIndex(row => row.kind === 42 && row.fields[0] === area && row.fields[1] === '0');
    const on = rows.findIndex(row => row.kind === 42 && row.fields[0] === area && row.fields[1] === '1');
    const again = rows.findIndex((row, index) => index > off && row.kind === 42 && row.fields[0] === area && row.fields[1] === '0');
    if (off < 0 || off > resume) failures.push(`resume: ${area} off ${off} not before all on ${resume}`);
    if (on < 0 || on < off || on > resume) failures.push(`resume: ${area} on ${on} not between off ${off} and all on ${resume}`);
    if (again >= 0) failures.push(`resume: ${area} off repeated at ${again}`);
  }
  return failures;
}

function refuelSpoolFailures(rows, intervals) {
  const specs = [];
  for (const interval of intervals) {
    const off = areaRows(rows, interval.area, '0').find(item => refuelRows(rows, interval.sink).some(row => row.index < item.index));
    const on = off && areaRows(rows, interval.area, '1').find(item => item.index > off.index);
    if (!off || !on) continue;
    const common = {
      source: interval.source,
      sourceClass: interval.sourceClass,
      sink: interval.sink,
      player: interval.player,
      tolerance: 0.01,
      mode: 'row',
    };
    specs.push({ ...common, name: `${interval.name} pre`, litres: interval.pre, from: -Infinity, to: off.index });
    specs.push({ ...common, name: `${interval.name} post`, litres: interval.post, from: on.index + 1, to: Infinity });
  }
  return consumeKind46(rows, specs);
}

function roundClientRefuelFailures(producers) {
  const failures = [];
  for (const producer of producers || []) {
    if (String(producer.producerId) === '1') continue;
    for (const row of producer.rawRows || []) {
      if (row.kind !== 46) continue;
      failures.push(`producer ${producer.producerId}: kind 46 ${(row.fields || []).join('|')}`);
    }
  }
  return failures;
}

module.exports = { refuelIntervalFailures, refuelSpoolFailures, joinHoldFailures, joinResumeFailures, roundClientRefuelFailures };
