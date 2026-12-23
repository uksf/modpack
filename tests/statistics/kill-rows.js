const SHOT = 1;
const DEATH = 4;
const IDENTITY = 14;
const CONTROL = 28;
const HITS = [2, 3];

function victimIds(producers, targetClass) {
  return new Set(producers.flatMap(producer => producer.rawRows).filter(row => row.kind === IDENTITY && row.fields.includes(targetClass)).map(row => row.fields[0]));
}

function killRows(producers, targetClass, weapon) {
  const victims = victimIds(producers, targetClass);
  const relevant = row => (row.kind === SHOT && row.fields[2] === weapon)
    || (HITS.includes(row.kind) && victims.has(row.fields[1]))
    || (row.kind === DEATH && victims.has(row.fields[0]))
    || row.kind === CONTROL;
  return producers.flatMap(producer => producer.rawRows.filter(relevant).map(row => ({ producer: producer.producerId, t: row.t, kind: row.kind, fields: row.fields })))
    .sort((left, right) => left.t - right.t);
}

module.exports = { killRows };
