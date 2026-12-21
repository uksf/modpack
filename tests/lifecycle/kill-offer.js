const { sleep } = require('../../dev_harness/lifecycle/lib/sleep');

const LATE = 'server did not offer kill before deadline';

async function beforeDeadline(promise, deadline) {
  let timer;
  const expired = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(LATE)), Math.max(deadline - Date.now(), 0)); });
  try { return await Promise.race([promise, expired]); } finally { clearTimeout(timer); }
}

async function waitForKillOffer(server, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = (await beforeDeadline(server(), deadline)).status;
    if (Date.now() >= deadline) break;
    if (status.stopPhase !== 1) throw new Error(`server left Ending before kill offer: phase ${status.stopPhase}`);
    const allowed = Date.parse(status.killAllowedAt);
    if (Number.isFinite(allowed) && Date.now() >= allowed) return status.killAllowedAt;
    await sleep(200);
  }
  throw new Error(LATE);
}

module.exports = { waitForKillOffer };
