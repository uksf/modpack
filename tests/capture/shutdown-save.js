const { failClosed } = require('./evidence');

function persistenceKey(text, world) {
  const runId = (String(text || '').match(/ArmaRun_([a-z0-9]+)/) || [])[1];
  return runId ? `uksf_persistence_key_${world}_arun_${runId}` : '';
}

function typeCounts(document) {
  const counts = {};
  for (const item of (document && document.objects) || []) {
    if (!item || typeof item !== 'object') continue;
    counts[item.type] = (counts[item.type] || 0) + 1;
  }
  return counts;
}

function savedShutdown(text, found, { boxes, uid }) {
  const outcome = String(text || '').split(/\r?\n/).filter(line => /Shutdown save outcome/.test(line)).join(' | ');
  const ended = String(text || '').split(/\r?\n/).filter(line => /Sending mission_ended/.test(line)).join(' | ');
  const document = found && found.found ? found.document : null;
  const counts = typeCounts(document);
  const players = (document && document.players) || {};
  return [
    failClosed('save outcome delivered', /outcome: delivered/.test(outcome), outcome || 'no save outcome line'),
    failClosed('mission_ended reports saved=true', /saved: true/.test(ended), ended || 'no mission_ended line'),
    failClosed(`API stored ${boxes} boxes`, !!document && (counts.Box_NATO_Ammo_F || 0) === boxes, JSON.stringify(document ? counts : 'no persistence document')),
    failClosed('API stored the player', !!uid && !!players[uid], `${uid || 'no uid'} in ${Object.keys(players).join(',') || 'none'}`),
  ];
}

async function readSavedShutdown(run, text, options) {
  const key = persistenceKey(text, options.world || 'VR');
  if (!key) return savedShutdown(text, null, options);
  try {
    return savedShutdown(text, await run.mongo('persistenceSessions', { key }), options);
  } catch (error) {
    const refused = savedShutdown(text, null, options);
    refused[2] = failClosed(`API stored ${options.boxes} boxes`, false, error.message);
    refused[3] = failClosed('API stored the player', false, error.message);
    return refused;
  }
}

module.exports = { persistenceKey, typeCounts, savedShutdown, readSavedShutdown };
