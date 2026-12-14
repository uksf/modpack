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

function unexplainedOwnerSwitches(producers) {
  const samples = new Map();
  const handoffs = new Map();
  for (const producer of producers) {
    for (const row of producer.rawRows) {
      if (row.kind === 12) handoffs.set(row.id, (handoffs.get(row.id) || 0) + 1);
      if (row.kind !== 0) continue;
      const list = samples.get(row.id) || [];
      list.push({ t: row.t, producerId: producer.producerId });
      samples.set(row.id, list);
    }
  }
  const offenders = [];
  for (const [id, list] of samples) {
    list.sort((a, b) => a.t - b.t);
    const switches = list.filter((sample, i) => i > 0 && sample.producerId !== list[i - 1].producerId).length;
    if (switches > (handoffs.get(id) || 0)) offenders.push({ id, switches, handoffs: handoffs.get(id) || 0, producers: [...new Set(list.map(sample => sample.producerId))] });
  }
  return offenders;
}

module.exports = { joinShots, chronologicalSpan, unexplainedOwnerSwitches };
