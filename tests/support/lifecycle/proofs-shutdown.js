const { lines, order, lifecycleLine } = require('./evidence');
const { lifecycleMatches, SHUTDOWN, END, OPEN_WITHOUT_HC, RESTARTED } = require('../../lifecycle/lifecycle-report');
const { getUserInfoErrors, presenceCheck } = require('../../admission/player-events');
const { shutdownFrameWindow } = require('../../lifecycle/frame-window');
const { SAVE_NOTICE, RESTART_COMMAND } = require('../../lifecycle/forbidden-lines');

function frameLog(text) {
  return { lines: pattern => lines(text, pattern) };
}

function framesOk(text, occurrence = -1) {
  const frames = shutdownFrameWindow(frameLog(text), occurrence);
  return frames.length > 0 && Math.max(...frames) < 1000;
}

function delivered(text, saved) {
  const outcome = lines(text, /Shutdown save outcome/).join(' | ');
  const ended = lines(text, /Sending mission_ended/).join(' | ');
  return {
    outcome,
    ended,
    outcomeOk: saved === /outcome: delivered/.test(outcome),
    endedOk: new RegExp(`saved: ${saved}`).test(ended),
  };
}

function stopProof({ text, doc, session, row, playerUid, hcUids }) {
  const types = (doc && doc.typeCounts) || {};
  const wps = ((doc && doc.positions) || {}).Box_NATO_Wps_F || [];
  const sequence = order(text, [/Shutdown save capture started/, /\[LC\] playerDisconnected/, /Sending mission_ended/]);
  const reported = lifecycleMatches(row, SHUTDOWN);
  const presence = presenceCheck(session, playerUid, hcUids);
  const save = delivered(text, true);
  const infoErrors = getUserInfoErrors(text);
  return [
    ['server log has no getuserinfo error', infoErrors.length === 0, infoErrors.slice(0, 3).join(' | ')],
    ['API row received the shutdown phases and sealed producers', reported.ok, reported.detail],
    ['editor object without an ID is not saved', !types.Box_NATO_Support_F, JSON.stringify(types)],
    ['editor object with an Eden ID is saved', types.Box_NATO_Grenades_F === 1, JSON.stringify(types)],
    ['unmarked object near the player is saved by the player-position scan', types.Box_NATO_Wps_F === 1, JSON.stringify(types)],
    ['unmarked object near a separate explicit marker is saved', types.Box_NATO_AmmoOrd_F === 1, JSON.stringify(types)],
    ['saved position keeps sub-centimetre precision', Math.abs((wps[0] || 0) - 2998.1234) < 0.001 && Math.abs((wps[1] || 0) - 2991.5678) < 0.001, JSON.stringify(wps)],
    ['capture starts before the player disconnects, then mission_ended', sequence.ok, sequence.at.join(',')],
    ['server logs "Statistics collection stopped" once', lines(text, /Statistics collection stopped/).length === 1, lines(text, /Statistics collection stopped/).join(' | ')],
    ['server logs "shutdown OCAP export requested" once', lines(text, /shutdown OCAP export requested/).length === 1, lines(text, /shutdown OCAP export requested/).join(' | ')],
    ['save outcome delivered', save.outcomeOk, save.outcome],
    ['mission_ended reports saved=true', save.endedOk, save.ended],
    ['API stored 50 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 50, JSON.stringify(doc && doc.typeCounts)],
    ['API stored the player', !!(doc && doc.players[playerUid]), JSON.stringify(doc && doc.players)],
    ['server frame time stays under 1000 ms from shutdown start to save outcome', framesOk(text), 'no in-window frame sample under 1000 ms'],
    ['player gets exactly one player_connected and one player_disconnected API event and the HC gets neither', presence.ok, presence.detail],
  ];
}

function latePlayerProof({ text, playerText, doc }) {
  const save = delivered(text, true);
  return [
    ['player froze for 15 s during shutdown', /\[LC\] freezeStart client \S+ 15/.test(playerText) && /\[LC\] freezeEnd client /.test(playerText), (playerText.match(/\[LC\] freeze\S+ client [^\n]*/g) || ['no freeze lines']).join(' | ')],
    ['save outcome delivered', save.outcomeOk, save.outcome],
    ['API stored 20 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 20, JSON.stringify(doc && doc.typeCounts)],
  ];
}

function outageRecoverProof({ text, doc }) {
  const save = delivered(text, true);
  return [
    ['save outcome delivered', save.outcomeOk, save.outcome],
    ['API stored 50 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 50, JSON.stringify(doc && doc.typeCounts)],
  ];
}

function outageLostProof({ text, doc, serverGone }) {
  const save = delivered(text, false);
  return [
    ['server exits while the API is down', serverGone, 'server still running'],
    ['RPT reports the save was not stored', /Shutdown save outcome: lost/.test(text), lines(text, /Shutdown save outcome/).join(' | ')],
    ['save outcome not delivered', save.outcomeOk, save.outcome],
    ['API stored nothing', !doc, JSON.stringify(doc)],
  ];
}

function endMissionProof({ text, doc, row, exited, stopStatus }) {
  const sequence = order(text, [/Shutdown save outcome: delivered/, /Sending mission_ended for \S+, saved: true/, /\[LC\] MPEnded server /]);
  const reported = lifecycleMatches(row, END);
  return [
    ['mission ended', /\[LC\] MPEnded server /.test(text), (text.match(/\[LC\] MPEnded server [^\n]*/) || ['no MPEnded line'])[0]],
    ['API row received the end phases and sealed producers', reported.ok, reported.detail],
    ['save delivered, then mission_ended saved=true, then MPEnded', sequence.ok, sequence.at.join(',')],
    ['API stored 30 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 30, JSON.stringify(doc && doc.typeCounts)],
    ['server and HC processes exit after a website stop', stopStatus === 200 && exited, `stop ${stopStatus}`],
  ];
}

function restartProof({ text, doc, before, after, playerUid, loads, helipads, markers }) {
  const first = lifecycleMatches(before, OPEN_WITHOUT_HC);
  const second = lifecycleMatches(after, { ...RESTARTED, otherRun: before && before.run ? before.run : 'none' });
  const sequence = order(text, [/Shutdown save outcome: delivered/, /Sending mission_ended for \S+, saved: true/, /\[LC\] MPEnded server /]);
  const types = (doc && doc.typeCounts) || {};
  const uids = Object.keys((doc && doc.players) || {});
  const reloaded = loads && loads[1] && loads[1].match(/loaded server [\d.]+ (\w+) (\d+)/);
  return [
    ['API row shows the first run with every producer open', first.ok, first.detail],
    ['mission ended for restart', /\[LC\] MPEnded server /.test(text), 'no MPEnded line'],
    ['restarted mission reloads the 25 saved boxes plus the Eden-ID and in-game boxes from the load event', !!(reloaded && reloaded[1] === 'event' && +reloaded[2] === 27), (loads || []).join(' | ')],
    ['a legacy saved copy of a mission object does not load beside the original', !!(helipads && /helipads server [\d.]+ 1$/.test(helipads[1] || '')), (helipads || []).join(' | ')],
    ['restarted mission receives the saved marker from the API in SQF order', !!(markers && /"_USER_DEFINED #0\/990\/1",\[3010\.25,2990\.75,0\],"ICON","hd_dot","Solid",\[1,1\],"ColorRed",1,42\.5,"LC Marker"/.test(markers[1] || '')), (markers || []).join(' | ')],
    ['save delivered, then mission_ended saved=true, then MPEnded', sequence.ok, sequence.at.join(',')],
    ['API row moved to the restarted run with no phases from the first run', second.ok, second.detail],
    ['restart does not duplicate mission objects', !types.Box_NATO_Support_F && !types.Land_HelipadEmpty_F && types.Box_NATO_Grenades_F === 1, JSON.stringify(types)],
    ['only the player is stored', uids.length === 1 && uids[0] === playerUid, uids.join(',')],
  ];
}

function stopDuringRestartProof({ text, doc }) {
  const save = delivered(text, true);
  const shutdown = order(text, [/Shutdown save outcome/, /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): command #shutdown/]);
  return [
    ['the upgrade is not a second capture', lines(text, /Shutdown save capture started/).length === 1, lines(text, /Shutdown save capture started/).join(' | ')],
    ['the mission is not restarted', lines(text, /\[LC\] loaded server /).length === 1 && !RESTART_COMMAND.test(text), lines(text, /\[LC\] loaded server /).concat(lines(text, RESTART_COMMAND)).join(' | ')],
    ['one shutdown save runs', lines(text, /Shutdown save outcome/).length === 1, lines(text, /Shutdown save outcome/).join(' | ')],
    ['one #shutdown after the save outcome', lines(text, /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): command #shutdown/).length === 1 && shutdown.ok, String(shutdown.ok)],
    ['save outcome delivered', save.outcomeOk, save.outcome],
    ['API stored 40 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 40, JSON.stringify(doc && doc.typeCounts)],
  ];
}

function vehicleProof({ text, doc, playerUid, placed }) {
  const types = (doc && doc.typeCounts) || {};
  const seat = doc && doc.players[playerUid] && doc.players[playerUid].vehicleState;
  return [
    ['player sits in the base MRAP and the LSV moved (precondition)', !!(placed && placed[1] === 'B_MRAP_01_F' && +placed[3] > 5), placed ? placed[0] : 'no vehicles line'],
    ['the Eden-marked editor box is still saved', types.Box_NATO_Grenades_F === 1, JSON.stringify(types)],
    ['the moved mission vehicle is saved', types.B_LSV_01_unarmed_F === 1, JSON.stringify(types)],
    ['the unmoved mission vehicle the player sat in is not saved', !types.B_MRAP_01_F, JSON.stringify(types)],
    ['the player record has no seat in the unsaved vehicle', !!(seat && seat.vehicleId === '' && seat.index === -1), JSON.stringify(seat)],
    ['server log has the vehicles precondition', /\[LC\] vehicles server /.test(text), 'missing vehicles line'],
  ];
}

function noPersistenceProof({ text, exited }) {
  const report = (text.match(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): report persistence shutdown [^\r\n]*/) || ['no persistence shutdown report'])[0];
  const notice = text.match(SAVE_NOTICE);
  return [
    ['server exits after drain', exited, exited ? 'server exited' : 'server or HC still running'],
    ['unconfigured save reports unsaved', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): report persistence shutdown done unsaved/.test(text), report],
    ['unconfigured mission does not capture or send saving and delivering notices', !SAVE_NOTICE.test(text), (notice || ['no capture or save notices'])[0]],
  ];
}

function idleShutdownProof({ text, idleText, statusBody, idleStatus, plainStatus, doc }) {
  const refused = text.match(lifecycleLine('shutdown idle refused (\\d+)'));
  const save = delivered(text, true);
  return [
    ['GET /server advertises the idle check', statusBody.includes('["checksIdleShutdown",true]'), `idle check ${statusBody.includes('["checksIdleShutdown",true]')}`],
    ['idle shutdown command accepted', idleStatus === 200, String(idleStatus)],
    ['idle shutdown is refused for the one player', !!(refused && refused[1] === '1'), refused ? refused[0] : 'no idle refusal'],
    ['idle shutdown requests nothing', !lifecycleLine('request shutdown ').test(idleText), lines(idleText, lifecycleLine('request ')).join(' | ')],
    ['plain shutdown command accepted', plainStatus === 200, String(plainStatus)],
    ['plain shutdown requests shutdown once', lines(text, lifecycleLine('request shutdown ')).length === 1, lines(text, lifecycleLine('request ')).join(' | ')],
    ['save outcome delivered', save.outcomeOk, save.outcome],
    ['API stored 0 boxes', doc && (doc.typeCounts.Box_NATO_Ammo_F || 0) === 0, JSON.stringify(doc && doc.typeCounts)],
  ];
}

module.exports = {
  stopProof, latePlayerProof, outageRecoverProof, outageLostProof, endMissionProof, restartProof,
  stopDuringRestartProof, vehicleProof, noPersistenceProof, idleShutdownProof, framesOk,
};
