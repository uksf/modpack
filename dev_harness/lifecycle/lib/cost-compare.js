const fs = require('fs');

const LINE = /\[LCCOST\] (\S+) (\S+) (\S+) (\S+) (\d+) handler ([-+eE\d.]+) (\d+) world ([-+eE\d.]+) (\d+) reads ([-+eE\d.]+) (\d+) build ([-+eE\d.]+) (\d+) flush ([-+eE\d.]+) (\d+) whole ([-+eE\d.]+) (\d+) rows (\d+) fields (\d+) extension (\d+) bytes (\d+) calls (\d+) watched (-?\d+)(?: drain (\d+) position (\d+) direction (\d+) velocity (\d+) weapon (\d+) aim (\d+) animation (\d+) stance (\d+) up (\d+) visited (\d+))?/g;
const VISIT_LINE = /\[LCCOSTVISIT\] (\S+) (\S+) (\S+) (\d+) (\S+)/g;
const MODES = ['normal', 'constant', 'skip'];
const PARTS = ['position', 'direction', 'velocity', 'weapon', 'aim', 'animation', 'stance', 'up'];

function count(value) {
  return value === undefined ? null : +value;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function range(values) {
  const finite = values.filter(value => Number.isFinite(value));
  return { n: finite.length, median: median(finite), min: finite.length ? Math.min(...finite) : null, max: finite.length ? Math.max(...finite) : null };
}

function perFrame(total, calls) {
  return calls ? total / calls : null;
}

function parseCost(text) {
  const windows = [];
  for (const match of text.matchAll(LINE)) {
    const [, role, slot, name, mode, stage, handlerMs, handlerCalls, worldMs, worldCalls, readsMs, readsCalls, buildMs, buildCalls, flushMs, flushCalls, wholeMs, wholeN, rows, fields, extension, bytes, calls, watched, drain, position, direction, velocity, weapon, aim, animation, stance, up, visited] = match;
    windows.push({
      role, slot, name, mode, stage: +stage,
      handlerMs: +handlerMs, handlerCalls: +handlerCalls,
      worldMs: +worldMs, worldCalls: +worldCalls,
      readsMs: +readsMs, readsCalls: +readsCalls,
      buildMs: +buildMs, buildCalls: +buildCalls,
      flushMs: +flushMs, flushCalls: +flushCalls,
      wholeMs: +wholeMs, wholeN: +wholeN,
      rows: +rows, fields: +fields, extension: +extension, bytes: +bytes, calls: +calls, watched: +watched,
      drain: count(drain),
      position: count(position), direction: count(direction), velocity: count(velocity), weapon: count(weapon),
      aim: count(aim), animation: count(animation), stance: count(stance), up: count(up),
      visitedCount: count(visited),
      visited: visited === undefined ? null : [],
    });
  }
  const byKey = new Map(windows.map(window => [`${window.role} ${window.slot} ${window.name} ${window.stage}`, window]));
  for (const [, role, slot, name, stage, ids] of text.matchAll(VISIT_LINE)) {
    const window = byKey.get(`${role} ${slot} ${name} ${+stage}`);
    if (window && window.visited) window.visited.push(...ids.split(','));
  }
  return windows;
}

function scheduleErrors(windows, repeats) {
  if (repeats == null) return [];
  const byName = new Map();
  for (const window of windows) {
    const listed = byName.get(window.name) || [];
    listed.push(window);
    byName.set(window.name, listed);
  }
  const errors = [];
  const expected = new Set();
  for (let index = 1; index <= repeats * 3; index++) {
    const offName = `off${index}`;
    const onName = `on${index}`;
    expected.add(offName);
    expected.add(onName);
    const offStage = (index - 1) * 2;
    const mode = MODES[(index - 1) % 3];
    const offs = byName.get(offName) || [];
    const ons = byName.get(onName) || [];
    if (offs.length !== 1) errors.push(`${offName} count ${offs.length}`);
    else {
      const off = offs[0];
      if (off.mode !== 'off') errors.push(`${offName} mode ${off.mode}`);
      if (off.stage !== offStage) errors.push(`${offName} stage ${off.stage} expected ${offStage}`);
      if (!(off.wholeN > 0)) errors.push(`${offName} whole frames ${off.wholeN}`);
    }
    if (ons.length !== 1) errors.push(`${onName} count ${ons.length}`);
    else {
      const on = ons[0];
      if (on.mode !== mode) errors.push(`${onName} mode ${on.mode} expected ${mode}`);
      if (on.stage !== offStage + 1) errors.push(`${onName} stage ${on.stage} expected ${offStage + 1}`);
      if (!(on.wholeN > 0)) errors.push(`${onName} whole frames ${on.wholeN}`);
    }
  }
  for (const name of byName.keys()) {
    if (!expected.has(name)) errors.push(`${name} is not in the schedule`);
  }
  return errors;
}

function blankMode() {
  return {
    repeats: 0,
    handlerMsPerFrame: range([]),
    wholeMsPerFrame: range([]),
    matchedOffWholeMsPerFrame: range([]),
    wholeMinusOff: range([]),
    readsMs: range([]),
    flushMs: range([]),
    rows: range([]),
    fieldsBypass: [],
    extensionBypass: [],
    bytes: [],
    calls: [],
    drain: [],
    watched: [],
    unmatched: ['schedule'],
  };
}

function summariseWindows(windows, repeats) {
  const errors = scheduleErrors(windows, repeats);
  if (repeats != null && errors.length) {
    return {
      role: windows[0]?.role || '',
      slot: windows[0]?.slot || '',
      windows,
      modes: { normal: blankMode(), constant: blankMode(), skip: blankMode() },
      confounds: [],
      scheduleErrors: errors,
    };
  }
  const byName = new Map(windows.map(window => [window.name, window]));
  const ons = windows.filter(window => window.mode !== 'off');
  for (const window of ons) {
    const indexed = /^(on|off)(\d+)$/.exec(window.name);
    const matchedOff = indexed ? byName.get(`off${indexed[2]}`) : null;
    window.matchedOff = matchedOff && matchedOff.mode === 'off' && matchedOff !== window ? matchedOff : null;
  }
  const modes = {};
  for (const mode of MODES) {
    const rows = ons.filter(window => window.mode === mode);
    modes[mode] = {
      repeats: rows.filter(window => window.matchedOff).length,
      handlerMsPerFrame: range(rows.map(window => perFrame(window.handlerMs, window.handlerCalls))),
      wholeMsPerFrame: range(rows.map(window => perFrame(window.wholeMs, window.wholeN))),
      matchedOffWholeMsPerFrame: range(rows.map(window => window.matchedOff ? perFrame(window.matchedOff.wholeMs, window.matchedOff.wholeN) : null)),
      wholeMinusOff: range(rows.map(window => {
        const on = perFrame(window.wholeMs, window.wholeN);
        const off = window.matchedOff ? perFrame(window.matchedOff.wholeMs, window.matchedOff.wholeN) : null;
        return on === null || off === null ? null : on - off;
      })),
      readsMs: range(rows.map(window => window.readsMs)),
      flushMs: range(rows.map(window => window.flushMs)),
      rows: range(rows.map(window => window.rows)),
      fieldsBypass: rows.map(window => window.fields),
      extensionBypass: rows.map(window => window.extension),
      bytes: rows.map(window => window.bytes),
      calls: rows.map(window => window.calls),
      drain: rows.map(window => window.drain),
      watched: rows.map(window => window.watched),
      unmatched: rows.filter(window => !window.matchedOff).map(window => window.name),
    };
  }
  const confounds = [];
  if (modes.normal.rows.median !== null && modes.constant.rows.median !== modes.normal.rows.median) {
    confounds.push(`constant median rows ${modes.constant.rows.median} differ from normal median rows ${modes.normal.rows.median}`);
  }
  if (modes.normal.rows.median !== null && modes.skip.rows.median !== modes.normal.rows.median) {
    confounds.push(`skip median rows ${modes.skip.rows.median} differ from normal median rows ${modes.normal.rows.median}`);
  }
  const summary = { role: windows[0]?.role || '', slot: windows[0]?.slot || '', windows, modes, confounds };
  if (repeats != null) summary.scheduleErrors = errors;
  return summary;
}

function counterErrors(windows, fixtures = 0) {
  const errors = [];
  for (const window of windows) {
    if (window.mode === 'off' || window.role === 'client') continue;
    const label = `${window.role} ${window.slot} ${window.name} ${window.mode}`;
    if (fixtures > 0) {
      if (window.readsCalls === 0) errors.push(`${label} reads calls 0 with ${fixtures} local fixtures`);
      if (window.buildCalls === 0) errors.push(`${label} build calls 0 with ${fixtures} local fixtures`);
    }
    if (window.rows === 0) errors.push(`${label} rows empty`);
    if (window.mode === 'skip') {
      if (window.extension === 0) errors.push(`${label} extension bypass empty`);
      if (window.bytes === 0) errors.push(`${label} formatted bytes empty`);
      if (window.calls !== 0) errors.push(`${label} extension calls ${window.calls} during bypass`);
      if (window.drain == null) errors.push(`${label} drain not recorded`);
    } else {
      if (window.calls === 0) errors.push(`${label} extension calls empty`);
      if (window.extension !== 0) errors.push(`${label} extension bypass ${window.extension} while calling`);
    }
    if (window.mode === 'constant' && window.fields === 0) errors.push(`${label} fields bypass empty`);
    if (window.mode !== 'constant' && window.fields !== 0) errors.push(`${label} fields bypass ${window.fields}`);
    if (!(window.flushCalls > 0)) errors.push(`${label} flush did not run`);
    if (!(window.handlerCalls > 0)) errors.push(`${label} handler did not run`);
    if (window.mode === 'constant') {
      if (PARTS.some(part => window[part] == null)) errors.push(`${label} field parts not recorded`);
      else {
        if (!(window.position > 0)) errors.push(`${label} position bypass ${window.position}`);
        for (const part of ['direction', 'velocity']) {
          if (window[part] !== window.position) errors.push(`${label} ${part} bypass ${window[part]}`);
        }
        for (const part of ['aim', 'animation', 'stance']) {
          if (window[part] !== window.weapon) errors.push(`${label} ${part} bypass ${window[part]}`);
        }
        if (window.weapon + window.up !== window.position) errors.push(`${label} man and vehicle bypass ${window.weapon} + ${window.up} is not ${window.position}`);
      }
    } else if (PARTS.some(part => window[part] != null && window[part] !== 0)) {
      const part = PARTS.find(name => window[name] !== 0);
      errors.push(`${label} ${part} bypass ${window[part]}`);
    }
  }
  return errors;
}

function localFixtures(text) {
  return [...text.matchAll(/\[LCOWNER\] LOCAL \["([^"]+)"/g)].map(match => match[1]);
}

function workloadErrors(text, windows = parseCost(text)) {
  const expected = localFixtures(text);
  const errors = [];
  for (const window of windows) {
    if (window.mode === 'off' || window.role === 'client') continue;
    const label = `${window.role} ${window.slot} ${window.name} ${window.mode}`;
    const visited = window.visited || [];
    if (window.visited == null) errors.push(`${label} visits not recorded`);
    else if (window.visited.length !== window.visitedCount) errors.push(`${label} visit list has ${window.visited.length} of ${window.visitedCount} ids`);
    for (const id of expected) {
      if (!visited.includes(id)) errors.push(`${label} fixture ${id} unsampled`);
    }
    for (const id of visited) {
      if (!expected.includes(id)) errors.push(`${label} visited ${id} is not a local fixture`);
    }
  }
  return errors;
}

function summariseFile(file, repeats) {
  const text = fs.readFileSync(file, 'latin1');
  const summary = summariseWindows(parseCost(text), repeats);
  summary.workloadErrors = workloadErrors(text, summary.windows);
  summary.fixtures = localFixtures(text).length;
  summary.restartErrors = [...text.matchAll(/\[LCOWNER\] RESTART [^\r\n]+/g)].map(match => match[0]);
  summary.file = file;
  return summary;
}

module.exports = { parseCost, summariseWindows, summariseFile, counterErrors, workloadErrors, median };
