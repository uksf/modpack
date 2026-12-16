const fs = require('fs');

const LINE = /\[LCCOST\] (\S+) (\S+) (\S+) (\S+) (\d+) handler ([-+eE\d.]+) (\d+) world ([-+eE\d.]+) (\d+) reads ([-+eE\d.]+) (\d+) build ([-+eE\d.]+) (\d+) flush ([-+eE\d.]+) (\d+) whole ([-+eE\d.]+) (\d+) rows (\d+) fields (\d+) extension (\d+) bytes (\d+) calls (\d+) watched (-?\d+)/g;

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
    const [, role, slot, name, mode, stage, handlerMs, handlerCalls, worldMs, worldCalls, readsMs, readsCalls, buildMs, buildCalls, flushMs, flushCalls, wholeMs, wholeN, rows, fields, extension, bytes, calls, watched] = match;
    windows.push({
      role, slot, name, mode, stage: +stage,
      handlerMs: +handlerMs, handlerCalls: +handlerCalls,
      worldMs: +worldMs, worldCalls: +worldCalls,
      readsMs: +readsMs, readsCalls: +readsCalls,
      buildMs: +buildMs, buildCalls: +buildCalls,
      flushMs: +flushMs, flushCalls: +flushCalls,
      wholeMs: +wholeMs, wholeN: +wholeN,
      rows: +rows, fields: +fields, extension: +extension, bytes: +bytes, calls: +calls, watched: +watched,
    });
  }
  return windows;
}

function indexOf(name) {
  const match = /^(on|off)(\d+)$/.exec(name);
  return match ? { kind: match[1], index: Number(match[2]) } : null;
}

function summariseWindows(windows) {
  const byName = new Map(windows.map(window => [window.name, window]));
  const ons = windows.filter(window => window.mode !== 'off');
  for (const window of ons) {
    const indexed = indexOf(window.name);
    window.matchedOff = indexed ? byName.get(`off${indexed.index}`) : null;
  }
  const modes = {};
  for (const mode of ['normal', 'constant', 'skip']) {
    const rows = ons.filter(window => window.mode === mode);
    modes[mode] = {
      repeats: rows.length,
      handlerMsPerFrame: range(rows.map(window => perFrame(window.handlerMs, window.handlerCalls))),
      wholeMsPerFrame: range(rows.map(window => perFrame(window.wholeMs, window.wholeN))),
      matchedOffWholeMsPerFrame: range(rows.map(window => window.matchedOff ? perFrame(window.matchedOff.wholeMs, window.matchedOff.wholeN) : null)),
      wholeMinusOff: range(rows.map(window => {
        const on = perFrame(window.wholeMs, window.wholeN);
        const off = window.matchedOff ? perFrame(window.matchedOff.wholeMs, window.matchedOff.wholeN) : null;
        return on === null || off === null ? null : on - off;
      })),
      handlerMinusOffWhole: range(rows.map(window => {
        const handler = perFrame(window.handlerMs, window.handlerCalls);
        const off = window.matchedOff ? perFrame(window.matchedOff.wholeMs, window.matchedOff.wholeN) : null;
        return handler === null || off === null ? null : handler;
      })),
      readsMs: range(rows.map(window => window.readsMs)),
      flushMs: range(rows.map(window => window.flushMs)),
      rows: range(rows.map(window => window.rows)),
      fieldsBypass: rows.map(window => window.fields),
      extensionBypass: rows.map(window => window.extension),
      bytes: rows.map(window => window.bytes),
      calls: rows.map(window => window.calls),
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
  return { role: windows[0]?.role || '', slot: windows[0]?.slot || '', windows, modes, confounds };
}

function summariseFile(file) {
  const text = fs.readFileSync(file, 'latin1');
  const summary = summariseWindows(parseCost(text));
  summary.restartErrors = [...text.matchAll(/\[LCOWNER\] RESTART [^\r\n]+/g)].map(match => match[0]);
  summary.file = file;
  return summary;
}

function counterErrors(windows) {
  const errors = [];
  for (const window of windows) {
    if (window.mode === 'off' || window.role === 'client') continue;
    const label = `${window.role} ${window.slot} ${window.name} ${window.mode}`;
    if (window.rows === 0) errors.push(`${label} rows empty`);
    if (window.mode === 'skip') {
      if (window.extension === 0) errors.push(`${label} extension bypass empty`);
      if (window.bytes === 0) errors.push(`${label} formatted bytes empty`);
      if (window.calls !== 0) errors.push(`${label} extension calls ${window.calls} during bypass`);
    } else {
      if (window.calls === 0) errors.push(`${label} extension calls empty`);
      if (window.extension !== 0) errors.push(`${label} extension bypass ${window.extension} while calling`);
    }
    if (window.mode === 'constant' && window.fields === 0) errors.push(`${label} fields bypass empty`);
    if (window.mode !== 'constant' && window.fields !== 0) errors.push(`${label} fields bypass ${window.fields}`);
  }
  return errors;
}

module.exports = { parseCost, summariseWindows, summariseFile, counterErrors, median };
