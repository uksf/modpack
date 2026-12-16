const JOINED = /\[UKSF\] \(lifecycle\) INFO: producer joined (\d+) (\d+)/g;

function joinedProducersSealed(text, from, to) {
  const joined = [...text.matchAll(JOINED)].map(match => match[2]);
  if (from < 0 || to <= from) return { ok: false, detail: `drain at ${from}, command at ${to}` };
  const window = text.slice(from, to);
  const unsealed = joined.filter(id => !new RegExp(`\\[UKSF\\] \\(lifecycle\\) INFO: seal ${id} (?:done|departed) `).test(window));
  return { ok: unsealed.length === 0, detail: `joined ${joined.join(',') || 'none'}, unsealed ${unsealed.join(',') || 'none'}` };
}

module.exports = { joinedProducersSealed };
