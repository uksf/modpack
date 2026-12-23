const { setTimeout: sleep } = require('node:timers/promises');

async function waitMissionEndRow(readProducers, runId, { timeoutMs = 60e3, pollMs = 1000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const server = (await readProducers()).find(producer => producer.producerId === '1');
      if (server && server.rawRows.some(row => row.kind === 20)) return;
      lastError = '';
    } catch (error) {
      lastError = `; last read failed: ${error.message}`;
    }
    await sleep(pollMs);
  }
  throw new Error(`no mission end row in the server segment of ${runId} within ${timeoutMs / 1000} s${lastError}`);
}

module.exports = { waitMissionEndRow };
