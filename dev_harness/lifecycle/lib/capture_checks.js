function producerId(row) {
  if (row.producerId === undefined || row.producerId === null || row.producerId === '') return null;
  return String(row.producerId);
}

function canonicalSequence(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value);
  if (!/^\d+(\.0+)?$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isInteger(number) || number <= 0) return null;
  return String(number);
}

function joinShots(rows) {
  const shots = rows.filter(row => row.kind === 1 && row.fields.length < 20);
  const hits = rows.filter(row => row.kind === 2 || row.kind === 3);
  const shotKeys = new Set();
  let invalid = false;
  for (const row of shots) {
    const producer = producerId(row);
    const sequence = canonicalSequence(row.fields && row.fields[1]);
    if (!producer || !sequence) {
      invalid = true;
      continue;
    }
    shotKeys.add(`${producer}\t${sequence}`);
  }
  const orphans = [];
  for (const row of hits) {
    const producer = producerId(row);
    const sequence = canonicalSequence(row.fields && row.fields[0]);
    if (!producer || !sequence || !shotKeys.has(`${producer}\t${sequence}`)) {
      invalid = !producer || !sequence || invalid;
      orphans.push(row);
    }
  }
  return { hits: hits.length, orphans: orphans.length, ok: hits.length > 0 && orphans.length === 0 && !invalid };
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
