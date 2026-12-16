const { sleep } = require('./sleep');

async function waitForKillOffer(server, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = (await server()).status;
    if (status.stopPhase !== 1) throw new Error(`server left Ending before kill offer: phase ${status.stopPhase}`);
    const allowed = Date.parse(status.killAllowedAt);
    if (Number.isFinite(allowed) && Date.now() >= allowed) return status.killAllowedAt;
    await sleep(200);
  }
  throw new Error('server did not offer kill before deadline');
}

module.exports = { waitForKillOffer };
