const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { afterShutdown, sleep } = require('./lib/checks');
const { compare, table } = require('./lib/parity-compare');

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

const SCENARIOS = {
  'stats-parity': {
    description: 'Record one mission with statistics and telemetry, then compare every player and mission figure',
    scenario: { objects: 0, statsParity: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LC\] parityDone server /, 520e3);
      for (const name of ['paritySpawned', 'parityRifle', 'parityLauncher', 'parityVehicle', 'parityRam', 'parityRevived', 'parityFinish', 'parityCivilian', 'parityCharge', 'parityUav', 'parityUavSkip', 'parityDone', 'entityKilled']) {
        for (const line of events(run, name)) run.note(name, line);
      }
      const fields = name => (events(run, name)[0] || '').replace(/^\[|\]$/g, '').split(',').map(part => part.trim());
      const dead = (label, name, index = 0) => run.check(label, fields(name)[index] === 'false', events(run, name)[0] || 'missing');
      dead('rifle kill', 'parityRifle');
      dead('charge kill', 'parityCharge');
      dead('occupied vehicle destroyed', 'parityVehicle');
      dead('occupied vehicle driver killed', 'parityVehicle', 1);
      dead('occupied vehicle crew killed', 'parityVehicle', 2);
      dead('collision death', 'parityRam');
      dead('unconscious casualty finished', 'parityFinish');
      dead('civilian death', 'parityCivilian');
      dead('uav target killed', 'parityUav');
      const revived = fields('parityRevived');
      run.check('revive', revived[1] === 'true' && /HEALTHY/.test(revived[0] || ''), events(run, 'parityRevived')[0] || 'missing');
      const finished = fields('parityDone');
      run.check('foot travel', Number(finished[2]) > 0, events(run, 'parityDone')[0] || 'missing');
      run.check('vehicle travel', Number(finished[3]) > 0, events(run, 'parityDone')[0] || 'missing');
      run.check('fuel draw', Number(finished[4]) < 1, events(run, 'parityDone')[0] || 'missing');
      run.check('parity script completed', !!done, events(run, 'parityDone')[0] || 'no parityDone');
      if (!done) return;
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
      const player = telemetry.players && telemetry.players[run.playerUid];
      const kills = (player && player.kills) || {};
      const methods = (telemetry.mission && telemetry.mission.killsByMethod) || {};
      const evidence = JSON.stringify({ kills, methods, fuel: player && player.totalFuelLitres, foot: player && player.distanceOnFoot, vehicle: player && player.distanceInVehicle });
      run.check('row evidence: collision', kills.collisions >= 1 && methods.collision >= 1, evidence);
      run.check('row evidence: civilian', kills.civilians >= 1 && methods.civilians >= 1, evidence);
      run.check('row evidence: uav operator', kills.asUavOperator >= 1 && methods.uavOperator >= 1, evidence);
      run.check('row evidence: direct enemy kill', kills.direct >= 1 && methods.direct >= 1, evidence);
      run.check('row evidence: occupied vehicle', (telemetry.mission && telemetry.mission.vehiclesDestroyed >= 1) && (kills.asVehicleCrew >= 1 || methods.vehicleCrew >= 1), evidence);
      run.check('row evidence: weapon', !!(player && player.killsByWeapon && Object.values(player.killsByWeapon).some(weapon => weapon.count >= 1)), evidence);
      run.check('row evidence: fuel litres', !!(player && player.totalFuelLitres > 0), evidence);
      run.check('row evidence: foot travel', !!(player && player.distanceOnFoot > 0), evidence);
      run.check('row evidence: vehicle travel', !!(player && player.distanceInVehicle > 0), evidence);
      const allow = fs.existsSync(path.join(__dirname, 'lib', 'parity-allow.json'))
        ? JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'parity-allow.json'), 'utf8'))
        : [];
      const result = compare(legacy, telemetry, allow);
      const report = table(result.rows);
      fs.writeFileSync(path.join(out, 'comparison.md'), report + '\n');
      run.note('comparison', report.slice(0, 4000));
      run.check('no unexplained statistics difference', result.unexplained.length === 0, result.unexplained.map(row => `${row.path} legacy=${JSON.stringify(row.legacy)} telemetry=${JSON.stringify(row.telemetry)}`).join('; ') || 'none');
    },
  },
};

module.exports = SCENARIOS;
