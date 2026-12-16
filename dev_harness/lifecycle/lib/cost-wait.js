const { execFile } = require('child_process');
const { waitOwnerEnd } = require('./owner-run');
const { sleep } = require('./sleep');

function processorLoad(stop) {
  return new Promise(resolve => {
    const child = execFile('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average'], { encoding: 'utf8', timeout: 20000 }, (error, stdout) => {
      resolve(error ? { error: error.message, at: new Date().toISOString() } : { load: Number(stdout.trim()), at: new Date().toISOString() });
    });
    const timer = setInterval(() => {
      if (!stop.done) return;
      clearInterval(timer);
      child.kill();
    }, 25);
    child.on('close', () => clearInterval(timer));
  });
}

async function pause(ms, stop) {
  const end = Date.now() + ms;
  while (!stop.done && Date.now() < end) await sleep(Math.min(25, Math.max(0, end - Date.now())));
}

async function sampleLoad(stop, samples) {
  while (!stop.done) {
    samples.push(await processorLoad(stop));
    if (stop.done) return;
    await pause(15000, stop);
  }
}

async function waitCompared(logs, timeoutMs, sample, now = Date.now, wait = sleep) {
  const stop = { done: false };
  const sampling = sample(stop);
  let failed = null;
  try {
    await waitOwnerEnd(logs, timeoutMs, now, wait);
  } catch (error) {
    failed = error;
  } finally {
    stop.done = true;
  }
  await sampling;
  if (failed) throw failed;
}

module.exports = { pause, sampleLoad, waitCompared };
