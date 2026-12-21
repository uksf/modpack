const { lines, order, lastIndex, lifecycleLine } = require('./evidence');
const { lifecycleMatches, RESTART_SAVE } = require('../../lifecycle/lifecycle-report');
const { SAVE_SKIPPED, RESTART_COMMAND } = require('../../lifecycle/forbidden-lines');
const { sealResults } = require('../../lifecycle/open-checks');

function openProof({ text, clientText, outcome, receipt, hcStillRunning, hcCount }) {
  const seals = sealResults(text);
  const producers = Object.keys(seals);
  const kicks = lines(text, /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): kick /);
  const stopping = text.match(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): event shutdown_stopping (\S+)/);
  const parsed = receipt;
  const playerSeal = (clientText.match(/seal done producer \S+ status \S+ (\S+)/g) || []).pop() || '';
  const checks = [
    ['drain waits for participants up to 45 s', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): phase drain \S+ shutdown 45 30/.test(text), 'no drain window'],
    ['seal starts on phase drain', /\[UKSF\] \(telemetry\) (?:INFO|WARNING|ERROR): seal begin/.test(text) && /seal begin/.test(clientText), 'seal missing on server or client'],
    ['player kicked once', kicks.length === 1, kicks.join(' | ')],
    ['HC not kicked', hcStillRunning, 'HC already exited'],
    ['save then #shutdown', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): command #shutdown/.test(text), 'no #shutdown'],
    ['server, HC and player each report exactly one seal result', producers.length === 2 + hcCount && producers.every(id => seals[id].length === 1), JSON.stringify(seals)],
    ['the player seal matched its receipt against the final segment', /status sealed done\b/.test(playerSeal) && Object.values(seals).every(([result]) => result === 'done'), playerSeal],
  ];
  if (outcome === 'unconfirmed') {
    checks.push(['bare 2xx leaves saveOutcome unconfirmed', !!(stopping && stopping[1] === 'unconfirmed'), stopping && stopping[1]]);
    checks.push(['shutdown save receipt committed', !!(parsed && (parsed.status === 'committed' || parsed.status === 'duplicate') && parsed.saveId && parsed.sha256), JSON.stringify(parsed)]);
  } else {
    checks.push(['shutdown save delivered', !!(stopping && stopping[1] === 'delivered' && parsed && (parsed.status === 'committed' || parsed.status === 'duplicate')), `${stopping && stopping[1]}`]);
  }
  return checks;
}

function partialProof({ text, doc, before, after, ids, overshoot, phase, capturing, queued, body, exited }) {
  const [reached, unreached] = ids;
  const find = (session, id) => session && (session.objects || []).find(object => object._id === id || object.id === id);
  const oldReached = find(before, reached);
  const newReached = find(after, reached);
  const oldUnreached = find(before, unreached);
  const newUnreached = find(after, unreached);
  return [
    ['server and HC processes exit', exited, 'server or HC still running'],
    ['save outcome reported delivered', /outcome: delivered/.test(lines(text, /Shutdown save outcome/).join(' | ')), lines(text, /Shutdown save outcome/).join(' | ')],
    ['partial capture was not skipped', !SAVE_SKIPPED.test(text), 'saveSkipped logged'],
    ['mission_ended reports saved=true', /saved: true/.test(lines(text, /Sending mission_ended/).join(' | ')), lines(text, /Sending mission_ended/).join(' | ')],
    ['API keeps all 600 boxes after a partial capture', doc && doc.typeCounts.Box_NATO_Ammo_F === 600, JSON.stringify(doc && doc.typeCounts)],
    ['capture was still running with the second object queued past its deadline', +overshoot > 0 && phase === 'capture' && capturing === 'true' && queued === 'true', `${overshoot} ${phase} ${capturing} ${queued}`],
    ['the persistence_save request at the HTTP boundary is not partial', !!(body && body.event.partial === false), body && JSON.stringify(body.event.partial)],
    ['a reached object was updated by this save', !!(oldReached && newReached && oldReached.customName !== 'partial-save-changed' && newReached.customName === 'partial-save-changed'), `${reached}: ${oldReached && oldReached.customName} -> ${newReached && newReached.customName}`],
    ['the second object was also updated', !!(oldUnreached && newUnreached && oldUnreached.customName !== 'partial-save-changed' && newUnreached.customName === 'partial-save-changed'), `${unreached}: ${oldUnreached && oldUnreached.customName} -> ${newUnreached && newUnreached.customName}`],
  ];
}

function terminalProof({ text, body, playerUid, objects, shapeMatches }) {
  const profile = (lines(text, /\[LC-SAVE\] profile /).pop()) || '';
  const mutatedAt = text.indexOf('[LC-SAVE] mutated');
  const saveAt = lastIndex(text, /API persistence save: /);
  const disconnectAt = lastIndex(text, /\[LC\] playerDisconnected/);
  return [
    ['frozen player data is in the terminal body after the player disconnected', !!(body && body.data.players[playerUid] && disconnectAt >= 0 && disconnectAt < saveAt), body && Object.keys(body.data.players).join(',')],
    ['frozen player position is the captured one', !!(body && body.data.players[playerUid] && body.data.players[playerUid].position[0] !== 1.5), body && JSON.stringify(body.data.players[playerUid] && body.data.players[playerUid].position)],
    ['terminal body session, object, player and data fields match the stored shape', shapeMatches, 'shape differs'],
    ['terminal serializer field is the value captured before the mutation', !!(body && body.data.lc_terminal === 'before-capture'), body && JSON.stringify(body.data.lc_terminal)],
    ['terminal body carries no post-capture mutation', !!(body && !body.raw.includes('mutated-after-capture') && body.data.objects.length >= objects), body && `${body.data.objects.length} objects`],
    ['terminal body leaves out the late joiner', !!(body && !('lateuid0000000001' in body.data.players)), body && Object.keys(body.data.players).join(',')],
    ['terminal body keeps the stored record of a player who was not frozen, unchanged', !!(body && body.data.players.storeduid00000001 && body.data.players.storeduid00000001.position[0] === 3000.5), body && JSON.stringify(body.data.players.storeduid00000001 && body.data.players.storeduid00000001.position)],
    ['mutation lands after capture and before submission', text.includes('[LC-SAVE] mutated') && mutatedAt < saveAt, `mutated ${mutatedAt} save ${saveAt}`],
    ['terminal profile keeps the stored record and carries no mutation or late joiner', /mutated=false late=false stored=true/.test(profile), profile],
  ];
}

function stopAfterRestartProof({ text, clientText, row, doc, playerUid }) {
  const reported = lifecycleMatches(row, RESTART_SAVE);
  const drains = [...text.matchAll(new RegExp(lifecycleLine('phase drain \\S+ (\\w+) ').source, 'g'))];
  const shutdownDrainAt = drains.length === 2 ? drains[1].index : Infinity;
  const kickAt = text.search(lifecycleLine(`kick ${playerUid} `));
  const commandAt = text.search(lifecycleLine('command #shutdown '));
  const drainReport = text.slice(shutdownDrainAt).match(lifecycleLine('report telemetry drain (\\w+)'));
  const upgradeAt = text.search(lifecycleLine('seal upload upgrade producer 1'));
  const serverSeal = upgradeAt >= 0 ? text.slice(upgradeAt).match(/seal done producer 1 status sealed (\w+) [^\r\n]*final \["[^"]+","[^"]+",\d+,"[a-f0-9]{64}"\]/) : null;
  const clientUpgradeAt = clientText.search(/seal upload upgrade producer /);
  const clientSeal = clientUpgradeAt >= 0 ? clientText.slice(clientUpgradeAt).match(/seal done producer \S+ status sealed (\w+)/) : null;
  const requestAt = text.search(lifecycleLine('request shutdown '));
  const stats = [...text.matchAll(/Statistics collection stopped/g)];
  const ocap = [...text.matchAll(/shutdown OCAP export requested/g)];
  return [
    ['the restart save is submitted and held at the API boundary', /API persistence save: /.test(text), 'no persistence save line'],
    ['the shutdown upgrade is accepted while the restart save is outstanding', requestAt >= 0, 'no shutdown request line'],
    ['API row received the restart phases, the shutdown drain, and sealed producers', reported.ok, reported.detail],
    ['API stored 20 boxes', doc && doc.typeCounts.Box_NATO_Ammo_F === 20, JSON.stringify(doc && doc.typeCounts)],
    ['a restart drain, then a shutdown drain after the save outcome', drains.length === 2 && drains[0][1] === 'restart' && drains[1][1] === 'shutdown' && drains[1].index > text.search(/Shutdown save outcome: delivered/), drains.map(match => match[0]).join(' | ')],
    ['the player is released by the shutdown drain before #shutdown', kickAt > shutdownDrainAt && commandAt > kickAt, `drain ${shutdownDrainAt}, kick ${kickAt}, command ${commandAt}`],
    ['the shutdown drain reports every producer done', !!(drainReport && drainReport[1] === 'done'), drainReport ? drainReport[0] : 'no telemetry drain report'],
    ['the server seal is upgraded to a matching upload receipt', upgradeAt >= 0 && !!(serverSeal && serverSeal[1] === 'done'), serverSeal ? serverSeal[0] : 'no upgraded server seal'],
    ['the player seal is upgraded to a matching upload receipt', !!(clientSeal && clientSeal[1] === 'done'), clientSeal ? clientSeal[0] : `upgrade at ${clientUpgradeAt}`],
    ['server logs "Statistics collection stopped" once, after the shutdown upgrade', stats.length === 1 && stats[0].index > requestAt, `${stats.length} lines`],
    ['server logs "shutdown OCAP export requested" once, after the shutdown upgrade', ocap.length === 1 && ocap[0].index > requestAt, `${ocap.length} lines`],
    ['the player sees the shutdown notice once after the upgrade', (clientText.match(/shutdown notice shown/g) || []).length === 1, `${(clientText.match(/shutdown notice shown/g) || []).length} notices`],
    ['the mission is not restarted', !RESTART_COMMAND.test(text), lines(text, RESTART_COMMAND).join(' | ')],
    ['one capture and one save', lines(text, /Shutdown save capture started/).length === 1 && lines(text, /Shutdown save outcome/).length === 1, lines(text, /Shutdown save (?:capture started|outcome)/).join(' | ')],
  ];
}

module.exports = { openProof, partialProof, terminalProof, stopAfterRestartProof };
