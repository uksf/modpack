const { test } = require('node:test');
const assert = require('node:assert/strict');
const { waitForKillOffer } = require('./kill-offer');

test('waits for the API kill offer in Ending', async () => {
  let calls = 0;
  const value = '2000-01-01T00:00:00Z';
  const result = await waitForKillOffer(async () => ({ status: { stopPhase: 1, killAllowedAt: ++calls === 1 ? null : value } }), 2000);
  assert.equal(result, value);
  assert.equal(calls, 2);
});

test('rejects an offer after Ending is over', async () => {
  await assert.rejects(waitForKillOffer(async () => ({ status: { stopPhase: 4 } }), 1000), /server left Ending before kill offer: phase 4/);
});

test('waits for an offer that becomes valid later', async () => {
  const at = new Date(Date.now() + 150).toISOString();
  let calls = 0;
  const result = await waitForKillOffer(async () => { calls++; return { status: { stopPhase: 1, killAllowedAt: at } }; }, 2000);
  assert.equal(result, at);
  assert.ok(calls > 1, `calls ${calls}`);
  assert.ok(Date.now() >= Date.parse(at));
});

test('rejects an offer whose response arrives after the deadline', async () => {
  const started = Date.now();
  const late = () => new Promise(resolve => setTimeout(() => resolve({ status: { stopPhase: 1, killAllowedAt: '2000-01-01T00:00:00Z' } }), 80));
  await assert.rejects(waitForKillOffer(late, 10), /server did not offer kill before deadline/);
  assert.ok(Date.now() - started < 70, `elapsed ${Date.now() - started}`);
});
