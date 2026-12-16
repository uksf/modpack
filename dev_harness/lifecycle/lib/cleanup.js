const { sleep } = require('./sleep');

async function waitForProcesses(list, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let processes;
  while ((processes = list()).length) {
    if (Date.now() >= deadline) throw new Error(`processes still running: ${processes.map(p => p.pid).join(', ')}`);
    await sleep(200);
  }
}

async function cleanupSteps(steps, log) {
  let failed = false;
  for (const [name, action] of steps) {
    try { await action(); } catch (error) {
      failed = true;
      log(`cleanup failed ${name}: ${error.message}`);
    }
  }
  return !failed;
}

module.exports = { waitForProcesses, cleanupSteps };
