const fs = require('fs');
const path = require('path');
const { archiveReader, spoolFiles } = require('./segments');
const { storage, summarise, toCsv } = require('./capacity');
const { player } = require('./manifest.json');

const LIVING_AI = 250;
const VEHICLES = 100;
const CREWED_VEHICLES = 10;
const SHOTS_PER_HOUR = 12000;
const HCS = ['hc:1', 'hc:2'];
const ROLES = ['server', ...HCS, ...(player ? ['player'] : [])];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function setting(name, fallback) {
  const value = Number(process.env[name] || fallback);
  if (!(value > 0)) throw new Error(`${name} must be a positive number, got ${process.env[name]}`);
  return value;
}

let calls = 0;

async function act(run, action, role, payload) {
  calls += 1;
  const result = await run.sqf(action, { id: `${action}-${calls}`, role, payload, timeoutSeconds: 120 });
  if (result.observed === null || result.observed === undefined) throw new Error(`${role} ${action}: ${result.detail || 'no value returned'}`);
  return result.observed;
}

async function readRole(run, role) {
  const [producerId, livingAi, vehicles, fpsAverage, fpsMinimum, shots, droppedRows] = await act(run, 'sample', role);
  return { producerId, livingAi, vehicles, fpsAverage, fpsMinimum, shots, droppedRows };
}

async function readRoles(run) {
  const roles = {};
  for (const role of ROLES) roles[role] = await readRole(run, role);
  return roles;
}

async function waitForCapture(run) {
  const deadline = Date.now() + 120e3;
  for (;;) {
    const roles = await readRoles(run);
    const closed = ROLES.filter(role => roles[role].producerId < 1);
    if (!closed.length) return;
    if (Date.now() >= deadline) throw new Error(`telemetry capture did not open on ${closed.join(', ')} within 120 s`);
    await sleep(2000);
  }
}

async function waitForUploads(root) {
  const deadline = Date.now() + 240e3;
  while (spoolFiles(root).length && Date.now() < deadline) await sleep(2000);
  return spoolFiles(root).map(file => `producer ${file.producerId} ${file.name}`).join(', ');
}

module.exports = async function scenario(run) {
  if (!run.runDir) throw new Error('this scenario needs the runner to expose run.runDir');
  const scale = setting('C1_SCALE', 1);
  const minutes = setting('C1_MINUTES', 30);
  const spoolRoot = path.join(run.runDir, 'telemetry');
  const results = path.join(run.runDir, 'results');
  fs.mkdirSync(results, { recursive: true });
  const readArchive = archiveReader(path.join(run.runDir, 'telemetry-archive'));
  const targetPerHc = Math.round(LIVING_AI * scale / HCS.length);
  const crewedPerHc = Math.max(1, Math.round(CREWED_VEHICLES * scale / HCS.length));
  const parked = Math.max(1, Math.round(VEHICLES * scale) - crewedPerHc * HCS.length);

  await waitForCapture(run);
  run.assert('parked vehicles created', await act(run, 'parked', 'server', String(parked)), parked);
  for (const [lane, role] of HCS.entries()) {
    const load = JSON.stringify([targetPerHc, crewedPerHc, SHOTS_PER_HOUR * scale / HCS.length, lane]);
    run.assert(`${role} load started`, await act(run, 'load', role, load), true);
  }

  const startMs = Date.now();
  const samples = [];
  for (let minute = 0; minute <= minutes; minute++) {
    await sleep(Math.max(0, startMs + minute * 60e3 - Date.now()));
    const roles = await readRoles(run);
    const files = spoolFiles(spoolRoot);
    samples.push({ minute, atMs: Date.now(), roles, archive: storage(readArchive()), spool: storage(files), waiting: storage(files.filter(file => file.sealed)) });
    fs.writeFileSync(path.join(results, 'capacity.csv'), toCsv(samples));
  }
  const endMs = Date.now();
  run.evidence('capacity series', samples);

  const stopped = await run.stop();
  run.assert('server and headless clients exited', JSON.stringify([stopped.survivors, stopped.failures]), '[[],[]]');
  const left = await waitForUploads(spoolRoot);
  const summary = { scale, minutes, targetPerHc, ...summarise({ segments: readArchive(), samples, startMs, endMs }) };
  run.evidence('capacity summary', summary);
  fs.writeFileSync(path.join(results, 'capacity.json'), `${JSON.stringify(summary, null, 2)}\n`);

  for (const role of HCS) {
    const most = summary.mostLivingAi[role];
    run.assert(`${role} reached 90% of ${targetPerHc} living AI`, most >= 0.9 * targetPerHc ? 'reached' : `most ${most}`, 'reached');
  }
  const last = samples.at(-1).roles;
  for (const role of ROLES) {
    const id = last[role].producerId;
    const missing = summary.producers[id] ? summary.producers[id].missing.join(',') : 'every segment';
    run.assert(`${role} producer ${id} archived with no missing segment`, missing, '');
  }
  run.assert('every role has its own producer', new Set(ROLES.map(role => last[role].producerId)).size, ROLES.length);
  run.assert('spool files left after the uploads', left, '');
  for (const role of ROLES) run.assert(`${role} rows dropped before the stop`, summary.droppedBeforeStop[role], 0);
};
