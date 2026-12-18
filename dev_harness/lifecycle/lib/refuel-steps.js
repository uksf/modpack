const { consumeKind46 } = require('./kind46');

function expectedWrites(elapsed) {
  const seconds = Number(elapsed);
  if (!(seconds > 30)) return 1;
  return 1 + Math.floor(seconds / 30);
}

function markerArea(name) {
  return `refuel:${name}`;
}

function markerIndex(rows, area, state, after = -1) {
  return rows.findIndex((row, index) => index > after && row.kind === 42 && String(row.fields[0]) === area && String(row.fields[1]) === state);
}

function stepBounds(rows, name) {
  const start = markerIndex(rows, markerArea(name), 'start');
  const stop = start < 0 ? -1 : markerIndex(rows, markerArea(name), 'stop', start);
  return { start, stop };
}

function enabledAt(rows, index) {
  let logistics = null;
  let all = null;
  for (let cursor = 0; cursor < index; cursor += 1) {
    const row = rows[cursor];
    if (!row || row.kind !== 42) continue;
    const area = String(row.fields[0]);
    const state = String(row.fields[1]);
    if (area === 'logistics') logistics = state;
    else if (area === 'all') all = state;
  }
  return logistics !== '0' && all !== '0';
}

function hide(masked, index) {
  masked[index] = { kind: 0, fields: [] };
}

function clientRefuelFailures(clientRows, phases, cases, serverRows = []) {
  const failures = [];
  const steps = [];
  const sinks = new Set();
  const rows = clientRows || [];
  const logged = cases || {};
  const masked = rows.map(row => row);
  const hidden = new Set();
  for (const name of ['before', 'full', 'after']) {
    const phase = (phases || {})[name];
    if (!phase || phase.player === undefined) continue;
    sinks.add(String(phase.car));
    const bounds = stepBounds(rows, name);
    if (bounds.start < 0 || bounds.stop < 0) failures.push(`${name}: step not marked`);
    steps.push({
      name,
      source: phase.truck,
      sourceClass: phase.truckClass,
      sink: phase.car,
      player: String(phase.player),
      litres: phase.litres,
      tolerance: Number(phase.tick) > 0 ? Number(phase.tick) : 0.01,
      count: expectedWrites(phase.elapsed),
      start: bounds.start,
      stop: bounds.stop,
    });
  }
  for (const name of ['client-logistics', 'client-pause']) {
    const value = logged[name];
    if (!value) {
      failures.push(`${name}: case not logged`);
      continue;
    }
    const [source, sourceClass, sink, player, pre, post, gap, area, tick, preElapsed, postElapsed] = value;
    sinks.add(String(sink));
    const tolerance = Number(tick) > 0 ? Number(tick) : 0.01;
    if (!(Number(gap) > tolerance)) failures.push(`${name}: gap ${gap} not over one tick of ${tolerance}`);
    const off = markerIndex(rows, area, '0');
    const on = markerIndex(rows, area, '1', off);
    if (off >= 0 && on >= 0) {
      for (let index = off + 1; index < on; index += 1) {
        const row = rows[index];
        if (!row || row.kind !== 46 || String(row.fields[2]) !== String(sink) || hidden.has(index)) continue;
        failures.push(`${name}: kind 46 in the off window: ${row.fields.join('|')}`);
        hidden.add(index);
        hide(masked, index);
      }
    }
    for (const [label, litres, elapsed] of [['pre', pre, preElapsed], ['post', post, postElapsed]]) {
      const bounds = stepBounds(rows, `${name}-${label}`);
      if (bounds.start < 0 || bounds.stop < 0) failures.push(`${name} ${label}: step not marked`);
      steps.push({
        name: `${name} ${label}`,
        source,
        sourceClass,
        sink,
        player: String(player),
        litres,
        tolerance,
        count: expectedWrites(elapsed),
        start: bounds.start,
        stop: bounds.stop,
      });
    }
  }
  if (phases && phases.during && phases.during.car) sinks.add(String(phases.during.car));
  for (const step of steps) {
    if (step.start < 0 || step.stop < 0) continue;
    for (let index = step.start + 1; index < step.stop; index += 1) {
      const row = rows[index];
      if (!row || row.kind !== 46 || hidden.has(index) || enabledAt(rows, index)) continue;
      failures.push(`${step.name}: kind 46 in the off window: ${row.fields.join('|')}`);
      hidden.add(index);
      hide(masked, index);
    }
  }
  failures.push(...consumeKind46(masked, steps.filter(step => step.start >= 0 && step.stop >= 0).map(step => ({
    name: step.name,
    source: step.source,
    sourceClass: step.sourceClass,
    sink: step.sink,
    player: step.player,
    litres: step.litres,
    tolerance: step.tolerance,
    from: step.start + 1,
    to: step.stop,
    mode: 'sum',
    count: step.count,
  }))));
  for (const row of serverRows) {
    if (row.kind === 46 && sinks.has(String(row.fields[2]))) failures.push(`server copy ${row.fields.join('|')}`);
  }
  return failures;
}

module.exports = { clientRefuelFailures, expectedWrites };
