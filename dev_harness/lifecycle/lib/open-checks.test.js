const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { oldEventWindow } = require('./open-checks');

const mission = path.join(__dirname, '..', 'mission');

const missing = [
  '19:11:38 [LC] remoteReady server 134.926 client 76561198041153310 uksflifecycle',
  '19:11:38 [LC] remoteReady server 134.903 hc  Jarvis',
  '19:14:39 [UKSF] (lifecycle) INFO: phase drain b737a151-a507-4579-a413-b4899dd46db2 shutdown 45 30',
].join('\n');

const clearNoSeal = [
  '19:11:38 [LC] remoteReady server 134.926 client 76561198041153310 uksflifecycle',
  '19:11:40 [LC-OPEN] old event',
  '19:11:48 [LC-OPEN] old-event-clear',
  '19:12:10 [UKSF] (lifecycle) INFO: phase drain b737a151-a507-4579-a413-b4899dd46db2 shutdown 45 30',
  '19:12:11 [UKSF] (telemetry) INFO: seal begin producer 1 tick 180.1',
].join('\n');

const sealAfterOldEvent = [
  '19:11:40 [LC-OPEN] old event',
  '19:11:41 [UKSF] (telemetry) INFO: seal begin producer 1 tick 140.2',
  '19:11:48 [LC-OPEN] old-event-clear',
].join('\n');

test('old shutdown event window fails when the clear line is missing', () => {
  const window = oldEventWindow(missing, '');
  assert.equal(window.closed, false);
  assert.equal(window.noSeal, false);
});

test('old shutdown event window passes when the clear line is present and no seal started', () => {
  const window = oldEventWindow(clearNoSeal, '19:11:38 [LC] ready client');
  assert.equal(window.closed, true);
  assert.equal(window.noSeal, true);
});

test('old shutdown event window fails when a seal begins after the old event', () => {
  const window = oldEventWindow(sealAfterOldEvent, '');
  assert.equal(window.closed, true);
  assert.equal(window.noSeal, false);
  const clientSeal = oldEventWindow(clearNoSeal.split('\n').slice(0, 3).join('\n'), '19:11:41 [UKSF] (telemetry) INFO: seal begin producer 3 tick 141');
  assert.equal(clientSeal.noSeal, false);
});

test('the seal probe is started from mission init and not from preInit', () => {
  const preInit = fs.readFileSync(path.join(mission, 'lcPreInit.sqf'), 'utf8');
  const initServer = fs.readFileSync(path.join(mission, 'initServer.sqf'), 'utf8');
  const open = fs.readFileSync(path.join(mission, 'open.sqf'), 'utf8');
  assert.equal(preInit.includes('open.sqf'), false);
  assert.equal(initServer.includes('execVM'), false);
  assert.match(initServer, /preprocessFileLineNumbers "open\.sqf"/);
  assert.match(open, /\[LC-OPEN\] probe/);
  assert.match(open, /CBA_fnc_waitUntilAndExecute/);
  assert.equal(/\bspawn\b/.test(open), false);
});

test('seal results are grouped by producer and late or other lines are ignored', () => {
  const { sealResults } = require('./open-checks');
  const text = '[UKSF] (lifecycle) INFO: seal 2 done ["run","2",3,"ab"]\n[UKSF] (lifecycle) INFO: seal 3 done []\n[UKSF] (lifecycle) WARNING: seal late 4 done []\n[UKSF] (lifecycle) WARNING: seal 5 timeout\n[UKSF] (lifecycle) INFO: seal 2 failed []\n[UKSF] (telemetry) INFO: seal begin producer 1 tick 1 sealed before false\n[UKSF] (lifecycle) INFO: seal 6 departed []\n[UKSF] (lifecycle) INFO: seal 7 sealed ["run","7",1,"cd"]\n[LC] seal 8 done []\n';
  assert.deepEqual(sealResults(text), { 2: ['done', 'failed'], 3: ['done'], 5: ['timeout'], 6: ['departed'], 7: ['sealed'] });
});
