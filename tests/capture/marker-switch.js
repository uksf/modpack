const areas = {
  markers: [21, 22, 23], buildings: [24], weather: [19], fps: [36], status: [33],
  turrets: [41], paths: [32], control: [28], medical: [7, 8, 15, 44, 45], explosives: [16, 17], objects: [], doors: [43], logistics: [46], loadouts: [47],
};

function markerTime(producers, serverId, name) {
  const server = producers.find(producer => producer.producerId === serverId);
  const marker = (server?.rawRows ?? []).find(row => row.kind === 21 && row.fields[0] === name);
  if (!marker) return null;
  if (Number.isFinite(marker.t)) return marker.t;
  return Number.isFinite(marker.stamp) ? marker.stamp : null;
}

const REPLICATION_GRACE_MS = 8000;

function boundedRows(rows, opening, cutoff) {
  const end = rows.findIndex(row => row.kind === 21 && row.fields[0] === 'lcMarker_after');
  return rows.filter((row, index) => {
    if (row.kind !== 42) return true;
    if (end >= 0 && index > end) return false;
    const time = Number.isFinite(row.t) ? row.t : row.stamp;
    if (opening != null && Number.isFinite(time) && time < opening) return false;
    return cutoff == null || !Number.isFinite(time) || time <= cutoff + REPLICATION_GRACE_MS;
  });
}

function switchFailures(producers, expectedIds, serverId, lateId, targets = Object.keys(areas)) {
  const failures = [];
  const opening = markerTime(producers, serverId, 'lcMarker_before');
  const cutoff = markerTime(producers, serverId, 'lcMarker_after');
  if (!expectedIds.includes(serverId)) failures.push(`server ${serverId} missing from expected producers`);
  for (const id of expectedIds) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    const bounded = boundedRows(rows, opening, cutoff);
    let gapStart = 0;
    let gapEnd = bounded.length;
    for (const area of targets) {
      const changes = bounded.filter(row => row.kind === 42 && row.fields[0] === area);
      const states = changes.map(row => row.fields[1]);
      if (states.length !== 2 || states[0] !== '0' || states[1] !== '1') {
        failures.push(`${id}: expected ${area} off then on, got ${JSON.stringify(states)}`);
        continue;
      }
      const off = bounded.indexOf(changes[0]);
      const on = bounded.indexOf(changes[1]);
      gapStart = Math.max(gapStart, off + 1);
      gapEnd = Math.min(gapEnd, on);
      const matches = row => areas[area].includes(row.kind);
      const leaked = bounded.slice(off + 1, on).find(matches);
      if (leaked) failures.push(`${id}: ${area} kind ${leaked.kind} while off`);
      const before = bounded.slice(0, off);
      if (id === lateId) {
        const early = before.find(row => row.kind === 0 || matches(row));
        if (early) failures.push(`${id}: kind ${early.kind} before initial ${area} state`);
      }
      for (const [phase, window] of [['before', before], ['after', bounded.slice(on + 1)]]) {
        if (id === lateId && phase === 'before') continue;
        if (area === 'fps' || (area === 'weather' && id === serverId)) {
          if (!window.some(matches)) failures.push(`${id}: no ${area} ${phase} switch interval`);
        }
        if (area !== 'markers') continue;
        if (!window.some(row => row.kind === 0)) failures.push(`${id}: no position ${phase} switch interval`);
        if (id !== serverId) continue;
        const marker = `lcMarker_${phase}`;
        if (!window.some(row => row.kind === 21 && row.fields[0] === marker)) failures.push(`${id}: missing ${marker}`);
      }
    }
    if (gapStart && !bounded.slice(gapStart, gapEnd).some(row => row.kind === 0)) {
      failures.push(`${id}: no position during switch interval`);
    }
  }
  return failures;
}

module.exports = { switchFailures };
