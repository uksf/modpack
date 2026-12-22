const test = require('node:test');
const assert = require('node:assert/strict');
const { projectPersistence } = require('./project');
const { order, persistenceKey } = require('./evidence');
const { stopProof, noPersistenceProof, idleShutdownProof } = require('./proofs-shutdown');
const { playDuringLoadProof, playerTokenProof } = require('./proofs-admission');
const { openProof } = require('./proofs-persistence');
const { killGuardsProof } = require('./proofs-guards');

test('persistence projection counts types and keeps the non-ammo position', () => {
  const doc = projectPersistence({
    key: 'uksf_persistence_key_VR_arun_abc',
    objects: [
      { type: 'Box_NATO_Ammo_F', position: [1, 2, 3] },
      { type: 'Box_NATO_Wps_F', position: [2998.1234, 2991.5678, 5] },
    ],
    markers: [{ text: 'LC Marker' }],
    players: { '76561198000000000': { position: [1, 2, 3], vehicleState: { vehicleId: '', index: -1 } } },
    savedAt: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(doc.typeCounts.Box_NATO_Ammo_F, 1);
  assert.deepEqual(doc.positions.Box_NATO_Wps_F, [2998.1234, 2991.5678, 5]);
  assert.deepEqual(doc.markerTexts, ['LC Marker']);
  assert.equal(doc.players['76561198000000000'].vehicleState.index, -1);
});

test('order fails when mission_ended precedes capture', () => {
  const text = 'Sending mission_ended\nShutdown save capture started\n';
  assert.equal(order(text, [/Shutdown save capture started/, /Sending mission_ended/]).ok, false);
  assert.equal(order('Shutdown save capture started\nSending mission_ended\n', [/Shutdown save capture started/, /Sending mission_ended/]).ok, true);
});

test('persistence key uses the run id and world', () => {
  assert.equal(persistenceKey('arma-run-abc123', 'VR'), 'uksf_persistence_key_VR_arun_abc123');
});

test('stop proof rejects a saved support box and a coarse position', () => {
  const doc = {
    typeCounts: { Box_NATO_Ammo_F: 50, Box_NATO_Support_F: 1, Box_NATO_Grenades_F: 1, Box_NATO_Wps_F: 1, Box_NATO_AmmoOrd_F: 1 },
    positions: { Box_NATO_Wps_F: [2998.2, 2991.5678, 5] },
    players: { '76561198000000000': { position: [1, 2, 3] } },
  };
  const text = [
    'Shutdown save capture started',
    '[LC] playerDisconnected server 1.0 76561198000000000 2 Tim',
    'Sending mission_ended for session-1, saved: true',
    'Statistics collection stopped',
    'shutdown OCAP export requested',
    'Shutdown save outcome: delivered',
    '[LC] shutdownStarted server 1 ',
    '[LC] frame server 2 60 20',
    '[LC] shutdownSaveFinished server 3 ',
    ' 4:10:25 Error in expression <((getUserInfo _owner) param [7, false])>',
  ].join('\n');
  const checks = Object.fromEntries(stopProof({
    text, doc, session: null, row: null, playerUid: '76561198000000000', hcUids: ['HC1'],
  }).map(([name, ok]) => [name, ok]));
  assert.equal(checks['editor object without an ID is not saved'], false);
  assert.equal(checks['saved position keeps sub-centimetre precision'], false);
  assert.equal(checks['API stored 50 boxes'], true);
  assert.equal(checks['server log has no getuserinfo error'], false);
});

test('no-persistence proof names a capture notice', () => {
  const text = '[UKSF] (lifecycle) INFO: report persistence shutdown done unsaved\nShutdown save capture started\n';
  const checks = Object.fromEntries(noPersistenceProof({ text, exited: true }).map(([name, ok, detail]) => [name, [ok, detail]]));
  assert.equal(checks['unconfigured save reports unsaved'][0], true);
  assert.equal(checks['unconfigured mission does not capture or send saving and delivering notices'][0], false);
  assert.match(checks['unconfigured mission does not capture or send saving and delivering notices'][1], /Shutdown save capture started/);
});

test('idle shutdown proof requires the refusal count to be the one player', () => {
  const text = '[UKSF] (lifecycle) INFO: shutdown idle refused 2\n[UKSF] (lifecycle) INFO: request shutdown generation 1\nShutdown save outcome: delivered\nSending mission_ended for s, saved: true\n';
  const checks = Object.fromEntries(idleShutdownProof({
    text, idleText: text, statusBody: '["checksIdleShutdown",true]', idleStatus: 200, plainStatus: 200,
    doc: { typeCounts: {} },
  }).map(([name, ok]) => [name, ok]));
  assert.equal(checks['idle shutdown is refused for the one player'], false);
  assert.equal(checks['GET /server advertises the idle check'], true);
});

test('idle shutdown proof reads the api refusal and judges requests only from the log before the plain shutdown', () => {
  const idleText = '15:21:03 [UKSF] (api) INFO: shutdown idle refused 1\n';
  const text = `${idleText}15:22:03 [UKSF] (lifecycle) INFO: request shutdown generation 1\nShutdown save outcome: delivered\n`;
  const checks = Object.fromEntries(idleShutdownProof({
    text, idleText, statusBody: '["checksIdleShutdown",true]', idleStatus: 200, plainStatus: 200, doc: { typeCounts: {} },
  }).map(([name, ok]) => [name, ok]));
  assert.equal(checks['idle shutdown is refused for the one player'], true);
  assert.equal(checks['idle shutdown requests nothing'], true);
  assert.equal(checks['plain shutdown requests shutdown once'], true);
  const early = Object.fromEntries(idleShutdownProof({
    text, idleText: text, statusBody: '', idleStatus: 200, plainStatus: 200, doc: { typeCounts: {} },
  }).map(([name, ok]) => [name, ok]));
  assert.equal(early['idle shutdown requests nothing'], false);
});

test('play-during-load proof fails when the spawn log says loaded true', () => {
  const checks = Object.fromEntries(playDuringLoadProof({
    text: '[LCLOAD] spawned 76561198000000000 loaded true\n[UKSF] (lifecycle) INFO: play admitted 76561198000000000 abc\n',
    exited: true,
  }).map(([name, ok, detail]) => [name, [ok, detail]]));
  assert.equal(checks['player spawns while persistence is still loading'][0], false);
  assert.match(checks['player spawns while persistence is still loading'][1], /loaded true/);
});

test('player token proof fails closed when the spool check is missing', () => {
  const checks = Object.fromEntries(playerTokenProof({ stored: 'stored abc 1', credential: null, exited: true }).map(([name, ok, detail]) => [name, [ok, detail]]));
  assert.equal(checks['stored credential exists in the player spool'][0], false);
  assert.equal(checks['stored credential exists in the player spool'][1], 'no credential check');
});

test('open-live proof requires an unconfirmed stopping line', () => {
  const checks = Object.fromEntries(openProof({
    text: '[UKSF] (lifecycle) INFO: phase drain server shutdown 45 30\n[UKSF] (telemetry) INFO: seal begin\n[UKSF] (lifecycle) INFO: kick 1\n[UKSF] (lifecycle) INFO: event shutdown_stopping delivered\n[UKSF] (lifecycle) INFO: command #shutdown\n[UKSF] (lifecycle) INFO: seal producer-1 done\n',
    clientText: 'seal begin\nseal done producer 9 status sealed done\n',
    outcome: 'unconfirmed',
    receipt: { status: 'committed', saveId: 's', sha256: 'a' },
    hcStillRunning: true,
    hcCount: 1,
  }).map(([name, ok]) => [name, ok]));
  assert.equal(checks['bare 2xx leaves saveOutcome unconfirmed'], false);
});

test('kill guards proof refuses an early confirmed kill', () => {
  const checks = Object.fromEntries(killGuardsProof({
    phases: ['Running'],
    early: { status: 200, text: 'killed' },
    unconfirmed: { status: 400, text: 'persistence data' },
    refusedAll: { status: 400, text: 'persistence data' },
    confirmed: { status: 200, text: 'ok' },
    stillRunning: true,
    exited: true,
    offline: true,
    doc: null,
  }).map(([name, ok]) => [name, ok]));
  assert.equal(checks['watcher saw Ending before the kill guards'], false);
  assert.equal(checks['kill refused while shutdown is proceeding normally'], false);
  assert.equal(checks['kill without confirmation refused'], true);
});
