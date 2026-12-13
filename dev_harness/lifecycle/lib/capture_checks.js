function joinShots(rows) {
  const shots = rows.filter(row => row.kind === 1 && row.fields.length < 20);
  const hits = rows.filter(row => row.kind === 2 || row.kind === 3);
  const key = (row, index) => `${row.producerId}\t${String(row.fields[index])}`;
  const shotKeys = new Set(shots.map(row => key(row, 1)));
  const orphans = hits.filter(row => !shotKeys.has(key(row, 0)));
  const zero = shots.some(row => String(row.fields[1]) === '0' || String(row.fields[1]) === '0:0')
    || hits.some(row => String(row.fields[0]) === '0' || String(row.fields[0]) === '0:0');
  return { hits: hits.length, orphans: orphans.length, ok: hits.length > 0 && orphans.length === 0 && !zero };
}

function chronologicalSpan(rows) {
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (const row of rows) {
    if (!Number.isFinite(row.t)) continue;
    if (row.t < min) min = row.t;
    if (row.t > max) max = row.t;
    count += 1;
  }
  return count >= 2 ? max - min : 0;
}

module.exports = { joinShots, chronologicalSpan };
