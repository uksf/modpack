const OPEN = /\[UKSF\] \(telemetry\) INFO: producer open (\d+) (\d+)/g;

const sealPattern = (id, results) => new RegExp(`\\[UKSF\\] \\(lifecycle\\) INFO: seal ${id} (?:${results}) `);
const list = ids => ids.join(',') || 'none';

function lateOpensSealed(text, from, to, gapFrom) {
  if (gapFrom < 0 || from <= gapFrom || to <= from) return { ok: false, detail: `restart drain at ${gapFrom}, shutdown drain at ${from}, command at ${to}` };
  const gap = text.slice(gapFrom, from);
  const opened = [...new Set([...gap.matchAll(OPEN)].map(match => match[2]))];
  if (opened.length === 0) return { ok: false, detail: 'no producer open between the restart drain and the shutdown drain' };
  const departed = opened.filter(id => sealPattern(id, 'departed').test(gap));
  const window = text.slice(from, to);
  const unsealed = opened.filter(id => !departed.includes(id) && !sealPattern(id, 'done|departed').test(window));
  return { ok: unsealed.length === 0, detail: `opened ${list(opened)}, departed before drain ${list(departed)}, unsealed ${list(unsealed)}` };
}

module.exports = { lateOpensSealed };
