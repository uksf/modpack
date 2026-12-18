const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { afterShutdown, sleep } = require('./lib/checks');
const { differences, table, expect } = require('./lib/parity-compare');

const HOST = path.join('C:/Users/Tim/.worktrees/api/parity/Tests/StatsParityHost/StatsParityHost.csproj');

function sessionId(run) {
  const hit = run.logs.server.text().match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : null;
}

function events(run, name) {
  const { probes } = require('./lib/logs');
  return probes(run.logs.server).filter(probe => probe.event === name).map(probe => probe.data);
}

function headerKey(file) {
  const header = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split(/\r?\n/, 1)[0].split('\t');
  return `${header[2]}/${header[4]}`;
}

function collectSegments(run, ctx, runId, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const roots = [
    path.join(ctx.vars.SERVER_PATH_DEV, 'uksf_telemetry', runId),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry', runId) : '',
  ].filter(Boolean);
  const files = [];
  const walk = dir => {
    if (!dir || !fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.seg.gz')) files.push(full);
    }
  };
  for (const root of roots) walk(root);
  const store = ctx.api && ctx.api.extraEnv.Telemetry__StorageRoot;
  for (const entry of ctx.db('telemetry-segments', { runId })) {
    const sha = String(entry.sha256 || '');
    const archived = store && path.join(store, sha);
    if (archived && fs.existsSync(archived)) files.push(archived);
  }
  const chosen = new Map();
  for (const file of files) {
    let key;
    try { key = headerKey(file); } catch (error) { run.note('segment header', `${file}: ${error.message}`); continue; }
    const current = chosen.get(key);
    if (!current || fs.statSync(file).size > fs.statSync(current).size) chosen.set(key, file);
  }
  for (const [key, file] of chosen) fs.copyFileSync(file, path.join(dest, `${key.replace(/[^\w.-]+/g, '_')}.seg.gz`));
  return chosen.size;
}

function expected(rifle) {
  return [
    { name: 'direct kills', path: ['kills', 'direct'], value: 4 },
    { name: 'indirect kills', path: ['kills', 'indirect'], value: 0 },
    { name: 'rifle kill', path: ['killsByWeapon', rifle, 'count'], value: 1 },
    { name: 'rifleman killed', path: ['killsByTargetType', 'infantry', 'types', 'O_Soldier_F'], value: 1 },
    { name: 'charge kill', path: ['killsByTargetType', 'infantry', 'types', 'O_Soldier_AR_F'], value: 1 },
    { name: 'infantry kills', path: ['killsByTargetType', 'infantry', 'count'], value: 2 },
    { name: 'truck kill', path: ['killsByTargetType', 'vehicle', 'types', 'O_Truck_02_transport_F'], value: 1 },
    { name: 'rpg kill', path: ['killsByWeapon', 'launch_RPG32_F', 'count'], value: 1 },
    { name: 'uav tank kill', path: ['killsByTargetType', 'vehicle', 'types', 'O_MBT_02_cannon_F'], value: 1 },
    { name: 'uav hellfire kill', path: ['killsByWeapon', 'ace_hellfire_launcher_drone', 'count'], value: 1 },
    { name: 'vehicles destroyed once each', path: ['mission', 'vehiclesDestroyed'], value: 2 },
    { name: 'foot metres', path: ['distanceOnFoot'], value: 80, tolerance: 10 },
    { name: 'vehicle metres', path: ['distanceInVehicle'], value: 160, tolerance: 10 },
    { name: 'fuel litres', path: ['totalFuelLitres'], value: 46, tolerance: 1 },
  ];
}

const SCENARIOS = {
  'stats-parity': {
    description: 'Record one scripted mission with statistics and telemetry, check named telemetry outcomes, and print the legacy difference table',
    scenario: { objects: 0, statsParity: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LC\] parityDone server /, 520e3);
      for (const name of ['paritySpawned', 'parityRifle', 'parityCharge', 'parityVehicle', 'parityUav', 'parityDone', 'entityKilled']) {
        for (const line of events(run, name)) run.note(name, line);
      }
      const fields = name => (events(run, name)[0] || '').replace(/^\[|\]$/g, '').split(',').map(part => part.trim());
      const dead = (label, name) => run.check(label, fields(name)[0] === 'false', events(run, name)[0] || 'missing');
      dead('rifle target dead', 'parityRifle');
      dead('charge target dead', 'parityCharge');
      dead('truck dead', 'parityVehicle');
      dead('uav target dead', 'parityUav');
      run.check('parity script completed', !!done, events(run, 'parityDone')[0] || 'no parityDone');
      if (!done) return;
      const rifle = fields('parityDone')[5].replace(/"/g, '');
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 0 });
      const id = sessionId(run);
      run.check('session id is known', !!id, 'no mission_ended session');
      if (!id) return;
      const deadline = Date.now() + 60e3;
      let legacy = null;
      while (Date.now() < deadline) {
        legacy = ctx.db('statistics-documents', { sessionId: id });
        if (legacy && legacy.players && legacy.players[run.playerUid]) break;
        await sleep(500);
      }
      const out = path.join(ctx.out, 'parity');
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, 'legacy.json'), JSON.stringify(legacy, null, 2));
      const segments = collectSegments(run, ctx, id, path.join(out, 'segments'));
      run.check('telemetry segments were archived', segments > 0, String(segments));
      if (!segments) return;
      const telemetryPath = path.join(out, 'telemetry.json');
      const built = execFileSync('dotnet', ['run', '--project', HOST, '-c', 'Debug', '--', path.join(out, 'segments'), telemetryPath], {
        encoding: 'utf8',
        timeout: 300000,
        cwd: 'C:/Users/Tim/.worktrees/api/parity',
      });
      run.note('telemetry build', built.trim());
      const telemetry = JSON.parse(fs.readFileSync(telemetryPath, 'utf8'));
      for (const outcome of expect(telemetry, run.playerUid, expected(rifle))) run.check(`telemetry: ${outcome.name}`, outcome.passed, outcome.detail);
      const report = table(differences(legacy, telemetry));
      fs.writeFileSync(path.join(out, 'comparison.md'), report + '\n');
      run.note('legacy versus telemetry (information only)', report.slice(0, 6000));
    },
  },
};

module.exports = SCENARIOS;
