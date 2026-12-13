function writerProducer(value) {
  if (typeof value !== 'string' || !/^-?(0|[1-9]\d*)$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < -2147483648 || number > 2147483647) return null;
  return String(number) === value ? value : null;
}

function producerId(row) {
  return writerProducer(row.producerId);
}

function canonicalSequence(value) {
  if (value === undefined || value === null || value === '') return null;
  const match = /^(0*)([1-9]\d*)(?:\.0+)?$/.exec(String(value));
  return match ? match[2] : null;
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
