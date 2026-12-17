const RECORDING_KINDS = [18, 20, 26, 42];
const isAll = state => row => row.kind === 42 && row.fields[0] === 'all' && row.fields[1] === state;

function pauseFailures(producers, ids) {
  const failures = [];
  for (const id of ids) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    const off = rows.findIndex(isAll('0'));
    const on = rows.findIndex(isAll('1'));
    if (off < 0 || on < off) {
      failures.push(`${id}: expected all off then on, got off ${off} on ${on}`);
      continue;
    }
    const leaked = rows.slice(off + 1, on).filter(row => !RECORDING_KINDS.includes(row.kind));
    if (leaked.length) failures.push(`${id}: ${leaked.length} rows while off, first kind ${leaked[0].kind}`);
    if (!rows.slice(0, off).some(row => row.kind === 0)) failures.push(`${id}: no position before off`);
    const after = rows.slice(on + 1);
    if (!after.some(row => row.kind === 12)) failures.push(`${id}: no kind 12 claim after on`);
    if (!after.some(row => row.kind === 0)) failures.push(`${id}: no position after on`);
    const lastOff = rows.findLastIndex(isAll('0'));
    if (lastOff <= on) {
      failures.push(`${id}: no second off after on`);
      continue;
    }
    const late = rows.slice(lastOff + 1).filter(row => !RECORDING_KINDS.includes(row.kind));
    if (late.length) failures.push(`${id}: ${late.length} rows after the second off, first kind ${late[0].kind}`);
  }
  return failures;
}

function startedOffFailures(producers, ids) {
  const failures = [];
  for (const id of ids) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    if (!rows.some(isAll('0'))) failures.push(`${id}: no all off row`);
    if (rows.some(isAll('1'))) failures.push(`${id}: all on row in a mission started off`);
    const leaked = rows.filter(row => !RECORDING_KINDS.includes(row.kind));
    if (leaked.length) failures.push(`${id}: ${leaked.length} capture rows, first kind ${leaked[0].kind}`);
  }
  return failures;
}

module.exports = { pauseFailures, startedOffFailures };
