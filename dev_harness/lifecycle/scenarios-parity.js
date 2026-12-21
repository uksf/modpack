const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { afterShutdown, sleep } = require('../../tests/lifecycle/checks');
const { afterStampWait, archiveFailure, parityStampReady, producersSealed, segmentsForRun } = require('../../tests/statistics/parity-check');

function sessionId(run) {
  const hit = run.logs.server.text().match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : null;
}

function events(run, name) {
  const { probes } = require('./lib/logs');
  return probes(run.logs.server).filter(probe => probe.event === name).map(probe => probe.data);
}

function archivedSegments(run, ctx, runId, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const store = ctx.api && ctx.api.extraEnv.Telemetry__StorageRoot;
  const entries = [];
  const indexed = ctx.db('telemetry-segments', { runId });
  for (const entry of indexed) {
    const sha = String(entry.sha256 || '');
    const file = store && path.join(store, sha);
    if (!file || !fs.existsSync(file)) continue;
    let header = '';
    try { header = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split(/\r?\n/, 1)[0]; }
    catch (error) { run.note('segment header', `${file}: ${error.message}`); continue; }
    entries.push({ file, header, sha });
  }
  const selected = segmentsForRun(entries, runId);
  for (const entry of selected) fs.copyFileSync(entry.file, path.join(dest, `${entry.sha}.seg.gz`));
  return { indexed: indexed.length, selected: selected.length, foreign: entries.length - selected.length };
}

function expected() {
  return [
    { name: 'direct kills', path: ['kills', 'direct'], value: 3 },
    { name: 'indirect kills', path: ['kills', 'indirect'], value: 0 },
    { name: 'charge kill', path: ['killsByTargetType', 'infantry', 'types', 'O_Soldier_AR_F'], value: 1 },
    { name: 'infantry kills', path: ['killsByTargetType', 'infantry', 'count'], value: 1 },
    { name: 'truck kill', path: ['killsByTargetType', 'vehicle', 'types', 'O_Truck_02_transport_F'], value: 1 },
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
    scenario: { objects: 0, statsParity: true, telemetryStatistics: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LC\] parityDone server /, 520e3);
      for (const name of ['paritySpawned', 'parityCharge', 'parityVehicle', 'parityUav', 'parityUavBefore', 'parityRelease', 'parityReturn', 'parityBoard', 'parityBoarded', 'parityDismount', 'parityDone', 'entityKilled']) {
        for (const line of events(run, name)) run.note(name, line);
      }
      const fields = name => (events(run, name)[0] || '').replace(/^\[|\]$/g, '').split(',').map(part => part.trim());
      const dead = (label, name) => run.check(label, fields(name)[0] === 'false', events(run, name)[0] || 'missing');
      dead('charge target dead', 'parityCharge');
      dead('truck dead', 'parityVehicle');
      dead('uav target dead', 'parityUav');
      run.check('parity script completed', !!done, events(run, 'parityDone')[0] || 'no parityDone');
      if (!done) return;
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 0 });
      const id = sessionId(run);
      run.check('session id is known', !!id, 'no mission_ended session');
      if (!id) return;
      const out = path.join(ctx.out, 'parity', id);
      fs.mkdirSync(out, { recursive: true });
      const deadline = Date.now() + 600e3;
      let persisted = null;
      let seen = -1;
      let stableAt = 0;
      let ready = false;
      while (Date.now() < deadline) {
        const listed = ctx.db('telemetry-segments', { runId: id });
        const count = Array.isArray(listed) ? listed.length : 0;
        if (count !== seen) {
          seen = count;
          stableAt = Date.now();
        }
        persisted = ctx.db('statistics-documents', { sessionId: id });
        const allSealed = producersSealed([
          run.logs.server.text(),
          ...run.logs.hcs.map(log => log.text()),
          ...(run.player ? [run.logs.client.text()] : []),
        ]);
        ready = parityStampReady({ count, stableMs: Date.now() - stableAt, persisted, runId: id, allSealed });
        if (ready) break;
        await sleep(2000);
      }
      fs.writeFileSync(path.join(out, 'persisted.json'), JSON.stringify(persisted, null, 2));
      const decision = afterStampWait(ready, persisted, id, seen, expected(), run.playerUid);
      if (decision.failed) {
        run.check('telemetry stamp for this run', false, decision.detail);
        return;
      }
      const segments = archivedSegments(run, ctx, id, path.join(out, 'segments'));
      const archive = archiveFailure(segments, persisted.mission.telemetrySegments);
      run.check('archive is exactly the stamped segments of this run', !archive, archive || `selected ${segments.selected}`);
      if (archive) return;
      for (const outcome of decision.outcomes) run.check(`telemetry: ${outcome.name}`, outcome.passed, outcome.detail);
    },
  },
};

module.exports = SCENARIOS;
