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

module.exports = { getUserInfoErrors, presenceCheck };
