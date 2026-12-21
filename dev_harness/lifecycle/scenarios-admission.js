const { Log } = require('./lib/logs');
const { readRunSegments } = require('../../tests/capture/captured');
const { afterShutdown, fullKey, order } = require('../../tests/lifecycle/checks');
const { refusedDisconnectStore } = require('../../tests/admission/disconnect-store');

const LIFECYCLE = '\\[UKSF\\] \\((?:lifecycle|api|persistence|telemetry)\\) (?:INFO|WARNING|ERROR): ';
const line = text => new RegExp(LIFECYCLE + text);

async function command(run, ctx, body) {
  const res = await fetch(`http://127.0.0.1:${ctx.serverApiPort}/command`, { method: 'POST', body: JSON.stringify(body) });
  run.note('command sent', `${JSON.stringify(body)} ${res.status}`);
  return res.status;
}

function savedDocument(run, ctx) {
  return ctx.db('persistence', { key: fullKey(run.scenario.persistenceKey, run.scenario.world) });
}

module.exports = {
  'join-after-stop': {
    description: 'A player connecting after shutdown starts is refused play, kicked before drain, stores nothing on disconnect and gets no telemetry producer',
    scenario: { player: true, headlessClients: 1, captureHold: 60, tokenProbe: true, stagingProbe: true },
    async run(run, ctx) {
      const first = await new Log('client', () => run.player.rpt).waitFor(/\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i, 90e3);
      run.check('first connection stores its producer token', !!first, first ? first[0] : 'first token not stored');
      const connections = run.logs.server.lines(/\[LC\] playerConnected server /).length;
      run.player.kill();
      await run.logs.server.waitFor(/\[LC\] playerDisconnected server /, 60e3);
      await run.player.launch();
      const joining = await new Log('late-client', () => run.player.rpt).waitFor(/sessionID/, 180e3);
      run.check('the relaunched client starts joining the server', !!joining, 'no sessionID in the relaunched client log');
      await run.stop();
      const reconnected = await run.logs.server.waitForCount(/\[LC\] playerConnected server /, connections + 1, 120e3);
      const serverText = run.logs.server.text();
      const stopAt = serverText.search(line('phase admitStop '));
      const lastConnectAt = serverText.lastIndexOf(`playerConnected server `);
      run.check('player connects again after stop', !!reconnected && stopAt >= 0 && lastConnectAt > stopAt, `admitStop at ${stopAt}, last connection at ${lastConnectAt}`);
      const refused = await run.logs.server.waitFor(line(`play refused ${run.playerUid} `), 60e3);
      run.check('the late connection is refused play', !!refused, 'no play refusal');
      run.check('server and HC exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
      const sealBegin = /\[UKSF\] \(telemetry\) (?:INFO|WARNING|ERROR): seal begin/;
      const window = order(run, [line(`play refused ${run.playerUid} `), sealBegin]);
      run.check('the late connection was in the mission before seal', window.ok, window.at.join(','));
      const late = new Log('late-client', () => run.player.rpt).lines(/\[LCTOKEN\] stored /);
      run.check('the late connection never stores a producer token', late.length === 0, late.join(' | '));
      const producers = first ? readRunSegments(run, ctx, first[1]) : [];
      const joins = producers.flatMap(producer => producer.rawRows.filter(row => row.kind === 26 && row.fields[2] === run.playerUid));
      run.check('only the first connection has a join row', !!first && joins.length === 1 && joins[0].fields[0] === first[2], JSON.stringify(joins.map(row => row.fields)));
      const sealLate = run.logs.server.lines(line('seal late '));
      run.check('no late seal', sealLate.length === 0, sealLate.join(' | '));
      const finalText = run.logs.server.text();
      const refusedAt = finalText.search(line(`play refused ${run.playerUid} `));
      const leftAt = Math.max(-1, ...[...finalText.matchAll(new RegExp(`\\[LC\\] playerDisconnected server \\S+ ${run.playerUid} `, 'g'))].map(match => match.index));
      const drainAt = finalText.search(line('phase drain '));
      run.check('the refused connection is removed before drain', refusedAt >= 0 && leftAt > refusedAt && drainAt > leftAt, `refused ${refusedAt}, left ${leftAt}, drain ${drainAt}`);
      const disconnects = run.logs.server.lines(new RegExp(`\\[LCSTAGE\\] disconnect ${run.playerUid} `));
      run.check('the refused connection was never admitted', disconnects.length === 2 && / admitted true$/.test(disconnects[0]) && / admitted false$/.test(disconnects[1]), disconnects.join(' | '));
      const store = refusedDisconnectStore(finalText, run.playerUid);
      run.check('the admitted connection stores on disconnect and the refused one does not', store.ok, store.detail);
    },
  },
  'stop-before-spawn': {
    description: 'A stop during the respawn countdown leaves the stored player record unchanged; a spawned player is saved',
    scenario: { player: true, headlessClients: 1, stagingProbe: true, respawnOnStart: 1, respawnDelay: 1 },
    async run(run, ctx) {
      const spawned = await run.logs.server.waitFor(/\[LCSTAGE\] spawned (\S+)/, 180e3);
      run.check('first connection spawns', !!spawned && spawned[1] === run.playerUid, spawned ? spawned[0] : 'first player did not spawn');
      await run.stop();
      const before = await afterShutdown(run, ctx, { boxes: 0 });
      const saved = before && before.players && before.players[run.playerUid];
      run.check('the spawned player is saved', !!saved && Array.isArray(saved.position), JSON.stringify(saved));
      run.scenario.staging = true;
      run.scenario.respawnDelay = 180;
      await run.relaunch('spawned');
      const admitted = await run.logs.server.waitFor(line(`play admitted ${run.playerUid} `), 90e3);
      run.check('stored player is admitted again', !!admitted, admitted ? admitted[0] : 'no second admission');
      await run.stop();
      const after = await afterShutdown(run, ctx, { boxes: 0 });
      run.check('the player never spawned before the stop', !run.logs.server.has(/\[LCSTAGE\] spawned /), run.logs.server.lines(/\[LCSTAGE\] /).join(' | '));
      const restored = after && after.players && after.players[run.playerUid];
      run.check('stored player record is unchanged after a stop during the countdown', !!saved && JSON.stringify(saved) === JSON.stringify(restored), `before ${JSON.stringify(saved)} after ${JSON.stringify(restored)}`);
    },
  },
  'stop-no-start-respawn': {
    description: 'In a mission with respawnOnStart 0 a player who never died is saved on stop',
    scenario: { player: true, headlessClients: 0, respawnOnStart: 0 },
    async run(run, ctx) {
      const admitted = await run.logs.server.waitFor(line(`play admitted ${run.playerUid} `), 180e3);
      run.check('player is admitted', !!admitted, admitted ? admitted[0] : 'no admission');
      await run.stop();
      const after = await afterShutdown(run, ctx, { boxes: 0 });
      const saved = after && after.players && after.players[run.playerUid];
      run.check('the player is saved without a respawn', !!saved && Array.isArray(saved.position), JSON.stringify(saved));
    },
  },
  'stop-during-load': {
    description: 'A completed load saves; a stop with cargo work still queued leaves the world unloaded and the earlier save intact',
    scenario: { objects: 5, createOnce: true, player: true, headlessClients: 0 },
    async run(run, ctx) {
      await run.stop();
      await afterShutdown(run, ctx, { boxes: 5 });
      await run.relaunch('seeded');
      await run.stop();
      const control = await afterShutdown(run, ctx, { boxes: 5 });
      run.check('a completed load is saved again', !!control && control.typeCounts.Box_NATO_Ammo_F === 5, JSON.stringify(control && control.typeCounts));
      run.scenario.loadCancel = true;
      run.scenario.waitForMission = false;
      for (const nested of [false, true]) {
        run.scenario.loadCancelNested = nested;
        const label = nested ? 'nested inventory callback' : 'outer dispatch';
        await run.relaunch(nested ? 'outer-cancelled' : 'control');
        const cancel = await run.logs.server.waitFor(/\[LCLOAD\] cancel box (\S+) pending (\d+) loaded (\S+)/, 300e3);
        run.check(`${label}: stop arrives with cargo work queued`, !!cancel && cancel[1] !== '' && cancel[2] === '1' && cancel[3] === 'false', cancel ? cancel[0] : 'no cancel probe');
        const drained = await run.logs.server.waitFor(/\[LCLOAD\] drained (\S+) pending (\d+) loaded (\S+)/, 60e3);
        run.check(`${label}: cancelled work drains without marking loaded before freeze releases`, !!drained && drained[1] === String(nested) && drained[2] === '0' && drained[3] === 'false', drained ? drained[0] : 'no drained probe');
        run.check(`${label}: server exits`, await run.waitForStop(300e3), 'server still running');
        const offline = await run.waitForRecordOffline(90e3);
        run.check(`${label}: API record returns to offline`, offline, run.phasesSeen().join(' > '));
        if (!offline) throw new Error(`${label}: API record did not return to offline`);
        const stopping = run.logs.server.lines(line('event shutdown_stopping '));
        run.check(`${label}: shutdown reports unsaved`, stopping.length === 1 && /event shutdown_stopping unsaved$/.test(stopping[0]), stopping.join(' | ') || 'no shutdown stopping event');
        const submitted = run.logs.server.lines(line('event shutdown_(?:saving|delivering)'));
        run.check(`${label}: no save is submitted`, submitted.length === 0 && !run.logs.server.has(/Shutdown save outcome/), submitted.join(' | ') || 'shutdown save outcome logged');
        const after = savedDocument(run, ctx);
        run.check(`${label}: earlier save is unchanged`, !!control && !!after && after.savedAt === control.savedAt && JSON.stringify(after.typeCounts) === JSON.stringify(control.typeCounts), `before ${control && control.savedAt} after ${after && after.savedAt}`);
      }
    },
  },
  'idle-shutdown': {
    description: 'An idle shutdown is refused while a player is connected; a plain shutdown still stops the server',
    scenario: { player: true, headlessClients: 1 },
    async run(run, ctx) {
      const response = await fetch(`http://127.0.0.1:${ctx.serverApiPort}/server`, { signal: AbortSignal.timeout(5000) });
      const status = await response.text();
      run.check('GET /server advertises the idle check', response.ok && status.includes('["checksIdleShutdown",true]'), `HTTP ${response.status}, idle check ${status.includes('["checksIdleShutdown",true]')}`);
      run.check('idle shutdown command accepted', await command(run, ctx, ['shutdown', 'idle']) === 200);
      const refused = await run.logs.server.waitFor(line('shutdown idle refused (\\d+)'), 60e3);
      run.check('idle shutdown is refused for the one player', !!refused && refused[1] === '1', refused ? refused[0] : 'no idle refusal');
      run.check('idle shutdown requests nothing', !run.logs.server.has(line('request shutdown ')), run.logs.server.lines(line('request ')).join(' | '));
      run.check('plain shutdown command accepted', await command(run, ctx, ['shutdown']) === 200);
      await afterShutdown(run, ctx, { boxes: 0 });
      run.check('plain shutdown requests shutdown once', run.logs.server.lines(line('request shutdown ')).length === 1, run.logs.server.lines(line('request ')).join(' | '));
    },
  },
};
