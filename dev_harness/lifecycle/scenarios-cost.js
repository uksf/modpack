const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const { ownerLogs, waitOwnerEnd } = require('./lib/owner-run');
const { summariseFile, counterErrors } = require('./lib/cost-compare');
const { sleep } = require('./lib/sleep');

function owned(capture) {
  return capture.groups * capture.infantry + capture.vehicles * 2;
}

function processorLoad() {
  return new Promise(resolve => {
    execFile('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average'], { encoding: 'utf8', timeout: 20000 }, (error, stdout) => {
      resolve(error ? { error: error.message, at: new Date().toISOString() } : { load: Number(stdout.trim()), at: new Date().toISOString() });
    });
  });
}

async function sampleLoad(stop, samples) {
  while (!stop.done) {
    samples.push(await processorLoad());
    if (stop.done) return;
    await sleep(15000);
  }
}

function capture(overrides) {
  return {
    seconds: 10,
    infantry: 10,
    groups: 25,
    vehicles: 2,
    settle: 30,
    pairs: 15,
    frameProfile: true,
    costCompare: true,
    ...overrides,
  };
}

async function runCost(run, ctx, timeoutMs) {
  const logs = ownerLogs(run);
  const samples = [];
  const stop = { done: false };
  const sampling = sampleLoad(stop, samples);
  let failed = null;
  try {
    await waitOwnerEnd(logs, timeoutMs);
  } catch (error) {
    failed = error;
  } finally {
    stop.done = true;
  }
  await sampling;
  const expected = owned(run.scenario.ownerCapture);
  const repeats = run.scenario.ownerCapture.pairs / 3;
  const results = logs.filter(log => log.file).map(log => ({ name: log.name, ...summariseFile(log.file) }));
  fs.writeFileSync(path.join(ctx.out, run.scenario.name, 'cost-compare.json'), JSON.stringify({ expected, repeats, results, load: samples, failed: failed ? String(failed.message || failed) : null }, null, 2));
  if (failed) throw failed;
  for (const result of results) {
    if (result.role === 'client') continue;
    const label = `${result.role} ${result.slot}`;
    run.check(`${label} no capture restart`, result.restartErrors.length === 0, JSON.stringify(result.restartErrors));
    for (const mode of ['normal', 'constant', 'skip']) {
      const side = result.modes[mode];
      run.check(`${label} ${mode} has ${repeats} matched windows`, side.repeats === repeats && side.unmatched.length === 0, JSON.stringify({ repeats: side.repeats, unmatched: side.unmatched }));
      run.check(`${label} ${mode} watched ${expected} local entities`, side.watched.length === repeats && side.watched.every(count => count === expected), JSON.stringify(side.watched));
    }
    run.check(`${label} normal bypass stayed at zero`, result.modes.normal.fieldsBypass.every(count => count === 0) && result.modes.normal.extensionBypass.every(count => count === 0), JSON.stringify({ fields: result.modes.normal.fieldsBypass, extension: result.modes.normal.extensionBypass }));
    run.check(`${label} constant pose bypass ran`, result.modes.constant.fieldsBypass.every(count => count > 0) && result.modes.constant.extensionBypass.every(count => count === 0), JSON.stringify(result.modes.constant.fieldsBypass));
    const counters = counterErrors(result.windows);
    run.check(`${label} counters named the work`, counters.length === 0, counters.join('; ') || 'rows, calls, and bypass counts were non-empty');
    run.check(`${label} extension bypass ran and formatted bytes`, result.modes.skip.extensionBypass.every(count => count > 0) && result.modes.skip.bytes.every(count => count > 0) && result.modes.skip.fieldsBypass.every(count => count === 0), JSON.stringify({ extension: result.modes.skip.extensionBypass, bytes: result.modes.skip.bytes }));
    for (const confound of result.confounds) run.note(`${label} confound`, confound);
    run.note(`${label} whole-frame minus matched off`, JSON.stringify(Object.fromEntries(['normal', 'constant', 'skip'].map(mode => [mode, result.modes[mode].wholeMinusOff]))));
    run.note(`${label} handler ms per frame`, JSON.stringify(Object.fromEntries(['normal', 'constant', 'skip'].map(mode => [mode, result.modes[mode].handlerMsPerFrame]))));
  }
  await run.stop();
  const stopped = await run.waitForStop(300e3);
  run.check('processes exited after the shutdown drain', stopped, stopped ? 'server and HCs exited' : 'server or HC still running');
}

const fullCapture = capture();
if (owned(fullCapture) !== 254) throw new Error(`cost-compare owns ${owned(fullCapture)}, expected 254`);

module.exports = {
  'cost-compare-smoke': {
    description: 'Short capture-cost probe: one window each of normal, constant pose, and skipped extension',
    scenario: { world: 'Altis', headlessClients: 1, player: true, ownerCapture: capture({ seconds: 8, infantry: 1, groups: 1, vehicles: 0, settle: 5, pairs: 3 }) },
    run: (run, ctx) => runCost(run, ctx, 280e3),
  },
  'cost-compare': {
    description: 'Matched off/on capture cost of normal, constant pose fields, and skipped telemetry batch extension at 254 entities',
    scenario: { world: 'Altis', headlessClients: 2, player: true, ownerCapture: fullCapture },
    run: (run, ctx) => runCost(run, ctx, 800e3),
  },
};
