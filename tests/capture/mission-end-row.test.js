const test = require('node:test');
const assert = require('node:assert/strict');
const { waitMissionEndRow } = require('./mission-end-row');

const FAST = { timeoutMs: 200, pollMs: 5 };

test('a segment that vanishes during one read is read again', async () => {
  let reads = 0;
  await waitMissionEndRow(async () => {
    reads += 1;
    if (reads === 1) throw new Error('ENOENT 000001.seg.gz');
    return [{ producerId: '1', rawRows: [{ kind: 20 }] }];
  }, 'run-a', FAST);
  assert.equal(reads, 2);
});

test('a missing row fails with the last read error', async () => {
  await assert.rejects(waitMissionEndRow(async () => { throw new Error('ENOENT 000001.seg.gz'); }, 'run-a', FAST), /last read failed: ENOENT 000001/);
  await assert.rejects(waitMissionEndRow(async () => [{ producerId: '3', rawRows: [{ kind: 20 }] }], 'run-a', FAST), /of run-a within 0.2 s$/);
});
