const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { isRunning, armaProcesses, killIdentity } = require('./lib/arma');
const { dediArgs } = require('./lib/launch_args');
const { killOwnTargets } = require('./lib/kill-scope');
const { assertRunning } = require('./lib/interrupt');

const { sleep, fullKey, order, afterShutdown, checkShutdownFrames } = require('./lib/checks');
const { readReportedLifecycle, SHUTDOWN, END, OPEN, RESTARTED } = require('./lib/lifecycle-report');
const { RESTART_COMMAND } = require('./lib/forbidden-lines');

const ORPHAN_STOP_TIMEOUT_MS = 120e3;

function spawnBareServer(ctx, name, apiUrl, port) {
  assertRunning('start a bare server');
  const profiles = path.join(ctx.out, name);
  fs.mkdirSync(profiles, { recursive: true });
  const exe = path.join(ctx.vars.SERVER_PATH_DEV, 'arma3server_x64.exe');
  const launch = String(ctx.runToken || 'launch').replace(/[^A-Za-z0-9_-]/g, '') || 'launch';
  const child = spawn(exe, dediArgs({ name, port, profiles, apiUrl, server: name, launch }),
    { cwd: ctx.vars.SERVER_PATH_DEV, detached: true, stdio: 'ignore' });
  child.unref();
  return child.pid;
}

const SCENARIOS = {
  stop: {
    description: 'Website stop with a player and an HC: player drained, save stored, everything exits',
    scenario: { objects: 50, markerProbe: true },
    async run(run, ctx) {
      await run.stop();
      const reported = await readReportedLifecycle(ctx, SHUTDOWN, 240e3);
      run.check('API row received the shutdown phases and sealed producers', reported.ok, reported.detail);
      const doc = await afterShutdown(run, ctx, { boxes: 50 });
      const types = (doc && doc.typeCounts) || {};
      run.check('editor object without an ID is not saved', !types.Box_NATO_Support_F, JSON.stringify(types));
      run.check('editor object with an Eden ID is saved', types.Box_NATO_Grenades_F === 1, JSON.stringify(types));
      run.check('unmarked object near the player is saved by the player-position scan', types.Box_NATO_Wps_F === 1, JSON.stringify(types));
      run.check('unmarked object near a separate explicit marker is saved', types.Box_NATO_AmmoOrd_F === 1, JSON.stringify(types));
      const wps = ((doc && doc.positions) || {}).Box_NATO_Wps_F || [];
      run.check('saved position keeps sub-centimetre precision', Math.abs(wps[0] - 2998.1234) < 0.001 && Math.abs(wps[1] - 2991.5678) < 0.001, JSON.stringify(wps));
      const o = order(run, [/Shutdown save capture started/, /\[LC\] playerDisconnected/, /Sending mission_ended/]);
      run.check('capture starts before the player disconnects, then mission_ended', o.ok, o.at.join(','));
      for (const marker of [/Statistics collection stopped/, /shutdown OCAP export requested/]) {
        run.check(`server logs "${marker.source}" once`, run.logs.server.lines(marker).length === 1, run.logs.server.lines(marker).join(' | '));
      }
    },
  },
  'late-player': {
    description: 'The player client freezes 15 s during shutdown; its state must still be stored',
    scenario: { objects: 20, freeze: 15 },
    async run(run, ctx) {
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 20 });
      const client = run.player && run.player.rpt && fs.existsSync(run.player.rpt) ? fs.readFileSync(run.player.rpt, 'latin1') : '';
      run.check('player froze for 15 s during shutdown', /\[LC\] freezeStart client \S+ 15/.test(client) && /\[LC\] freezeEnd client /.test(client), client.match(/\[LC\] freeze\S+ client [^\n]*/g)?.join(' | ') || 'no freeze lines');
    },
  },
  'api-outage-recover': {
    description: 'API goes down when the stop is sent and returns 30 s later; the save arrives inside the retry window',
    scenario: { objects: 50, serverFreeze: 8 },
    async run(run, ctx) {
      await run.stop();
      await ctx.api.stop();
      run.note('API down');
      await sleep(30e3);
      await ctx.api.start();
      run.note('API up');
      await afterShutdown(run, ctx, { boxes: 50 });
    },
  },
  'api-outage-lost': {
    description: 'API stays down past the 120 s retry window; the save is reported lost, the server still exits, the restarted API cleans up',
    scenario: { objects: 20, serverFreeze: 8 },
    async run(run, ctx) {
      await run.stop();
      await ctx.api.stop();
      run.note('API down');
      const exited = await run.logs.server.waitFor(/Shutdown save outcome: (\w+)/, 200e3);
      run.note('outcome', exited && exited[1]);
      const serverGone = () => run.ownProcesses().every(p => !/-config=/.test(p.commandLine));
      for (let i = 0; i < 60 && !serverGone(); i++) await sleep(1000);
      run.check('server exits while the API is down', serverGone(), run.ownProcesses().map(p => p.pid).join(','));
      await ctx.api.start();
      run.note('API up');
      await afterShutdown(run, ctx, { boxes: 20, saved: false });
      run.check('RPT reports the save was not stored', run.logs.server.has(/Shutdown save outcome: lost/));
    },
  },
  'end-mission': {
    description: 'endMission command: save delivered before mission_ended and MPEnded',
    scenario: { objects: 30 },
    async run(run, ctx) {
      await run.command('endMission');
      const mp = await run.logs.server.waitFor(/\[LC\] MPEnded server /, 200e3);
      run.check('mission ended', mp, mp ? mp[0] : 'no MPEnded line');
      const reported = await readReportedLifecycle(ctx, END, 120e3);
      run.check('API row received the end phases and sealed producers', reported.ok, reported.detail);
      const o = order(run, [/Shutdown save outcome: delivered/, /Sending mission_ended for \S+, saved: true/, /\[LC\] MPEnded server /]);
      run.check('save delivered, then mission_ended saved=true, then MPEnded', o.ok, o.at.join(','));
      const doc = ctx.db('persistence', { key: fullKey(run.scenario.persistenceKey, run.scenario.world) });
      run.check('API stored 30 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 30, JSON.stringify(doc && doc.typeCounts));
      const stop = await run.stop();
      run.check('server and HC processes exit after a website stop', stop.status === 200 && await run.waitForStop(240e3), `stop ${stop.status}; running ${run.ownProcesses().map(p => p.pid).join(',')}`);
    },
  },
  restart: {
    description: '#restart: save before restart, the restarted mission reloads it, a later stop stores both sets',
    scenario: { objects: 25, savedHelipad: 1 },
    async run(run, ctx) {
      const before = await readReportedLifecycle(ctx, OPEN, 120e3);
      run.check('API row shows the first run with every producer open', before.ok, before.detail);
      await run.command('restart');
      run.check('mission ended for restart', await run.logs.server.waitFor(/\[LC\] MPEnded server /, 200e3));
      checkShutdownFrames(run, 0);
      await run.player.relaunch();
      run.note('player relaunched', `pid ${run.player.pid}`);
      const loads = await run.logs.server.waitForCount(/\[LC\] loaded server /, 2, 300e3);
      const reloaded = loads && loads[1].match(/loaded server [\d.]+ (\w+) (\d+)/);
      run.check('restarted mission reloads the 25 saved boxes plus the Eden-ID and in-game boxes from the load event', reloaded && reloaded[1] === 'event' && +reloaded[2] === 27, loads ? loads.join(' | ') : 'no second load');
      const helipads = await run.logs.server.waitForCount(/\[LC\] helipads /, 2, 60e3);
      run.check('a legacy saved copy of a mission object does not load beside the original', helipads && /helipads server [\d.]+ 1$/.test(helipads[1]), helipads ? helipads.join(' | ') : 'no second count');
      const restartSave = ctx.db('persistence', { key: fullKey(run.scenario.persistenceKey, run.scenario.world) });
      run.check('API stores the marker with named fields', ((restartSave && restartSave.markerTexts) || []).includes('LC Marker'), JSON.stringify(restartSave && restartSave.markerTexts));
      const markers = await run.logs.server.waitForCount(/\[LC\] markers /, 2, 60e3);
      run.check('restarted mission receives the saved marker from the API in SQF order', markers && /"_USER_DEFINED #0\/990\/1",\[3010\.25,2990\.75,0\],"ICON","hd_dot","Solid",\[1,1\],"ColorRed",1,42\.5,"LC Marker"/.test(markers[1]), markers ? markers.join(' | ') : 'no second marker log');
      const o = order(run, [/Shutdown save outcome: delivered/, /Sending mission_ended for \S+, saved: true/, /\[LC\] MPEnded server /]);
      run.check('save delivered, then mission_ended saved=true, then MPEnded', o.ok, o.at.join(','));
      if (!await run.logs.server.waitForCount(/\[LC\] remoteReady server \S+ client/, 2, 300e3)) {
        run.check('player rejoins after restart', false, 'no second remoteReady');
        return;
      }
      const after = await readReportedLifecycle(ctx, { ...RESTARTED, otherRun: before.row ? before.row.run : 'none' }, 120e3);
      run.check('API row moved to the restarted run with no phases from the first run', after.ok, after.detail);
      await run.stop();
      const doc = await afterShutdown(run, ctx, { boxes: 50 });
      const types = (doc && doc.typeCounts) || {};
      run.check('restart does not duplicate mission objects', !types.Box_NATO_Support_F && !types.Land_HelipadEmpty_F && types.Box_NATO_Grenades_F === 1, JSON.stringify(types));
      const uids = Object.keys((doc && doc.players) || {});
      run.check('only the player is stored, not the HC', uids.length === 1 && uids[0] === run.playerUid, uids.join(','));
    },
  },
  'stop-during-restart': {
    description: 'A website stop arrives during the #restart save: the restart hands over to one full shutdown, a repeated shutdown is a no-op',
    scenario: { objects: 40, captureHold: 8 },
    async run(run, ctx) {
      await run.command('restart');
      run.check('restart capture started', await run.logs.server.waitFor(/Shutdown save capture started/, 60e3));
      await run.stop();
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 40 });
      run.check('the upgrade is not a second capture', run.logs.server.lines(/Shutdown save capture started/).length === 1, run.logs.server.lines(/Shutdown save capture started/).join(' | '));
      run.check('the mission is not restarted', run.logs.server.lines(/\[LC\] loaded server /).length === 1 && !run.logs.server.has(RESTART_COMMAND), run.logs.server.lines(/\[LC\] loaded server /).concat(run.logs.server.lines(RESTART_COMMAND)).join(' | '));
      run.check('one shutdown save runs', run.logs.server.lines(/Shutdown save outcome/).length === 1, run.logs.server.lines(/Shutdown save outcome/).join(' | '));
      run.check('one #shutdown after the save outcome', run.logs.server.lines(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): command #shutdown/).length === 1 && order(run, [/Shutdown save outcome/, /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): command #shutdown/]).ok);
    },
  },
  'vehicle-eligibility': {
    description: 'Mission vehicles without an Eden ID near a persistence marker: one moved over 5 m is saved, one at base with the player in it is not',
    scenario: { objects: 5, vehicles: true },
    async run(run, ctx) {
      const placed = await run.logs.server.waitFor(/\[LC\] vehicles server \S+ (\S+) (\w+) (\d+)/, 120e3);
      run.check('player sits in the base MRAP and the LSV moved (precondition)', placed && placed[1] === 'B_MRAP_01_F' && +placed[3] > 5, placed && placed[0]);
      await run.stop();
      const doc = await afterShutdown(run, ctx, { boxes: 5 });
      const types = (doc && doc.typeCounts) || {};
      run.check('the Eden-marked editor box is still saved', types.Box_NATO_Grenades_F === 1, JSON.stringify(types));
      run.check('the moved mission vehicle is saved', types.B_LSV_01_unarmed_F === 1, JSON.stringify(types));
      run.check('the unmoved mission vehicle the player sat in is not saved', !types.B_MRAP_01_F, JSON.stringify(types));
      const seat = doc && doc.players[run.playerUid] && doc.players[run.playerUid].vehicleState;
      run.check('the player record has no seat in the unsaved vehicle', seat && seat.vehicleId === '' && seat.index === -1, JSON.stringify(seat));
    },
  },
  'kill-guards': {
    description: 'Server held in Ending: kill and kill-all refuse without data-loss confirmation, confirmed kill works',
    scenario: { objects: 10, serverFreeze: 90 },
    async run(run, ctx) {
      await run.stop();
      const ending = Date.now() + 60e3;
      while (Date.now() < ending && !run.phasesSeen().includes('Ending')) await sleep(200);
      run.check('watcher saw Ending before the kill guards', run.phasesSeen().includes('Ending'), run.phasesSeen().join(' > ') || 'no phase');
      const early = await ctx.api.request('POST', `/gameservers/${run.serverId}/kill?confirmDataLoss=true`);
      run.check('kill refused while shutdown is proceeding normally', early.status === 400 && /stopping normally/.test(early.text), `${early.status} ${early.text.slice(0, 160)}`);
      const offer = await require('./lib/kill-offer').waitForKillOffer(() => ctx.api.server(ctx.serverName), 60e3);
      run.note('kill offered', offer);
      const kill = await ctx.api.request('POST', `/gameservers/${run.serverId}/kill`);
      run.check('kill without confirmation refused', kill.status === 400 && /persistence data/.test(kill.text), `${kill.status} ${kill.text.slice(0, 160)}`);
      const refusedAll = await killOwnTargets(ctx.api, run.ownProcesses().map(process => process.pid));
      if (!refusedAll.response) throw new Error(`refusing kill all: offered ${JSON.stringify(refusedAll.offered)}, foreign ${JSON.stringify(refusedAll.foreign)}`);
      const refused = refusedAll.response;
      run.check('kill all without confirmation refused', refused.status === 400 && /persistence data/.test(refused.text), `${refused.status} ${refused.text.slice(0, 160)}`);
      run.check('server still running after refused kills', run.ownProcesses().length > 0);
      const confirmed = await ctx.api.request('POST', `/gameservers/${run.serverId}/kill?confirmDataLoss=true`);
      run.check('confirmed kill accepted', confirmed.status === 200, `${confirmed.status} ${confirmed.text.slice(0, 160)}`);
      run.check('server and HC processes exit', await run.waitForExit(60e3));
      run.check('API record returns to offline', await run.waitForRecordOffline(60e3), run.phasesSeen().join(' > '));
      run.check('API stored nothing', !ctx.db('persistence', { key: fullKey(run.scenario.persistenceKey, run.scenario.world) }));
    },
  },
  orphans: {
    description: 'A crashed server: the API stops and prunes its confirmed HC, and an untracked Arma process is left alone',
    scenario: { player: false, headlessClients: 1, waitForMission: false },
    async run(run, ctx) {
      let untracked = 0;
      try {
        untracked = spawnBareServer(ctx, 'lc_orphan_untracked', ctx.api.url, ctx.gamePort + 30);
        run.extraPids.push(untracked);
        ctx.focusGuard.track(run.extraPids);
        let untrackedIdentity;
        for (let attempt = 0; attempt < 20 && !untrackedIdentity; attempt++) {
          untrackedIdentity = armaProcesses().find(process => process.pid === untracked && process.commandLine.split(/\s+/).includes(`-uksfTelemetryLaunch=${ctx.runToken}`));
          if (!untrackedIdentity) await sleep(500);
        }
        if (!untrackedIdentity) throw new Error(`untracked process ${untracked} identity was not available`);
        const record = await ctx.api.server(ctx.serverName);
        const serverPid = record.processId;
        const hcPids = (record.headlessClients || []).map(hc => hc.processId);
        run.note('orphan setup', `server ${serverPid}, hc ${hcPids.join(',')}, untracked ${untracked}`);
        if (hcPids.length !== 1) throw new Error(`expected one tracked HC, found ${JSON.stringify(record.headlessClients)}`);
        const server = run.ownProcesses().find(process => process.pid === serverPid);
        if (!server || !killIdentity(server)) throw new Error(`refusing to kill server ${serverPid}: identity not owned or changed`);
        let tracked = hcPids;
        const deadline = Date.now() + ORPHAN_STOP_TIMEOUT_MS;
        while (Date.now() < deadline && (hcPids.some(isRunning) || tracked.length)) {
          await sleep(2000);
          tracked = ((await ctx.api.server(ctx.serverName)).headlessClients || []).map(hc => hc.processId);
        }
        run.check('dedicated server is gone', !isRunning(serverPid), String(serverPid));
        run.check('the API stops the HC of its crashed server', !hcPids.some(isRunning), hcPids.join(','));
        run.check('the stopped HC is pruned from its row', tracked.length === 0, JSON.stringify(tracked));
        run.check('untracked process is left alone', isRunning(untracked), String(untracked));
      } finally {
        const listed = armaProcesses().filter(process => process.commandLine.split(/\s+/).includes(`-uksfTelemetryLaunch=${ctx.runToken}`) && process.commandLine.includes('lc_orphan_untracked'));
        for (const process of listed) {
          if (!killIdentity(process, listed) && isRunning(process.pid)) run.note('cleanup refused changed identity', String(process.pid));
        }
        if (untracked && isRunning(untracked) && !listed.length) run.note('cleanup missed untracked server', String(untracked));
      }
    },
  },
};

Object.assign(SCENARIOS, require('./scenarios-data'));
Object.assign(SCENARIOS, require('./scenarios-owner'));
Object.assign(SCENARIOS, require('./scenarios-capture'));
Object.assign(SCENARIOS, require('./scenarios-open'));
Object.assign(SCENARIOS, require('./scenarios-terminal'));
Object.assign(SCENARIOS, require('./scenarios-upload'));
Object.assign(SCENARIOS, require('./scenarios-sampler'));
Object.assign(SCENARIOS, require('./scenarios-token'));
Object.assign(SCENARIOS, require('./scenarios-unconfigured'));
Object.assign(SCENARIOS, require('./scenarios-frame'));
Object.assign(SCENARIOS, require('./scenarios-cost'));
Object.assign(SCENARIOS, require('./scenarios-unreadable'));
Object.assign(SCENARIOS, require('./scenarios-capture-lanes'));
Object.assign(SCENARIOS, require('./scenarios-objects'));
Object.assign(SCENARIOS, require('./scenarios-late-token'));
Object.assign(SCENARIOS, require('./scenarios-open-stress'));
Object.assign(SCENARIOS, require('./scenarios-handoff'));
Object.assign(SCENARIOS, require('./scenarios-seat'));
Object.assign(SCENARIOS, require('./scenarios-return'));
Object.assign(SCENARIOS, require('./scenarios-settle'));
Object.assign(SCENARIOS, require('./scenarios-switch'));
Object.assign(SCENARIOS, require('./scenarios-off'));
Object.assign(SCENARIOS, require('./scenarios-medical'));
Object.assign(SCENARIOS, require('./scenarios-panel'));
Object.assign(SCENARIOS, require('./scenarios-load'));
Object.assign(SCENARIOS, require('./scenarios-staging'));
Object.assign(SCENARIOS, require('./scenarios-rejoin'));
Object.assign(SCENARIOS, require('./scenarios-admission'));
Object.assign(SCENARIOS, require('./scenarios-round'));
Object.assign(SCENARIOS, require('./scenarios-loadout'));
Object.assign(SCENARIOS, require('./scenarios-parity'));

module.exports = { SCENARIOS, fullKey };
