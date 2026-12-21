const { sleep } = require('../../dev_harness/lifecycle/lib/sleep');

function stamp(line) {
  const match = String(line).match(/(\d+:\d+:\d+)/);
  return match ? match[1] : '';
}

function getUserInfoErrors(text) {
  const lines = String(text || '').split(/\r?\n/);
  const errors = [];
  lines.forEach((line, index) => {
    if (/getuserinfo/i.test(line) && /\bError\b/.test(line)) {
      errors.push(line.trim());
      return;
    }
    if (!/\bError Type\b/.test(line)) return;
    const mark = stamp(line);
    const nearby = lines.slice(Math.max(0, index - 3), index).some(item => /getuserinfo/i.test(item) && stamp(item) === mark);
    if (nearby) errors.push(line.trim());
  });
  return errors;
}

function hcUidsFromLog(text) {
  const uids = new Set();
  for (const match of String(text || '').matchAll(/\[LC\] (?:remoteReady server \S+ hc|playerConnected server \S+) (\S+)/g)) {
    if (match[1].startsWith('HC')) uids.add(match[1]);
  }
  return [...uids];
}

function sessionIdFromLog(text) {
  const hit = String(text || '').match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : '';
}

function presenceCounts(session) {
  const entries = (session && (session.playerPresence || session.PlayerPresence)) || [];
  const counts = {};
  for (const entry of entries) {
    if (!entry) continue;
    const uid = String(entry.uid ?? entry.Uid ?? '');
    const row = counts[uid] || { connected: 0, disconnected: 0 };
    if (entry.connected || entry.Connected) row.connected += 1;
    if (entry.disconnected || entry.Disconnected) row.disconnected += 1;
    counts[uid] = row;
  }
  return counts;
}

function rowOf(counts, uid) {
  return counts[uid] || { connected: 0, disconnected: 0 };
}

function presenceCheck(session, playerUid, hcUids) {
  const counts = presenceCounts(session);
  const player = rowOf(counts, playerUid);
  const hc = (hcUids || []).filter(Boolean);
  const hcHits = hc.filter(uid => {
    const row = rowOf(counts, uid);
    return row.connected !== 0 || row.disconnected !== 0;
  });
  const others = Object.entries(counts).filter(([uid, row]) => uid !== playerUid && !hc.includes(uid) && (row.connected || row.disconnected));
  const ok = !!playerUid && hc.length > 0 && player.connected === 1 && player.disconnected === 1 && hcHits.length === 0 && others.length === 0;
  const hcDetail = hc.length
    ? hc.map(uid => {
      const row = rowOf(counts, uid);
      return `${uid} connected ${row.connected} disconnected ${row.disconnected}`;
    }).join('; ')
    : 'none';
  const otherDetail = others.length
    ? others.map(([uid, row]) => `${uid} connected ${row.connected} disconnected ${row.disconnected}`).join('; ')
    : 'none';
  return {
    ok,
    detail: `player ${playerUid || '(missing)'} connected ${player.connected} disconnected ${player.disconnected}; HC ${hcDetail}; other ${otherDetail}`,
  };
}

async function assertPlayerApiEvents(run, ctx) {
  const text = run.logs.server.text();
  const infoErrors = getUserInfoErrors(text);
  run.check('server log has no getuserinfo error', infoErrors.length === 0, infoErrors.slice(0, 3).join(' | ') || 'none');
  const sessionId = sessionIdFromLog(text);
  const hcUids = hcUidsFromLog(text);
  let presence = { ok: false, detail: 'no mission session' };
  if (!sessionId) presence = { ok: false, detail: 'no mission_ended session id in the server log' };
  else if (!hcUids.length) presence = { ok: false, detail: 'no HC uid in the server log' };
  else if (!ctx.db) presence = { ok: false, detail: 'mission session reader is not available' };
  else {
    const deadline = Date.now() + 60e3;
    while (Date.now() < deadline) {
      presence = presenceCheck(ctx.db('mission-session', { sessionId }), run.playerUid, hcUids);
      if (presence.ok) break;
      await sleep(500);
    }
  }
  run.check('player gets exactly one player_connected and one player_disconnected API event and the HC gets neither', presence.ok, presence.detail);
}

module.exports = {
  getUserInfoErrors,
  hcUidsFromLog,
  sessionIdFromLog,
  presenceCounts,
  presenceCheck,
  assertPlayerApiEvents,
};
