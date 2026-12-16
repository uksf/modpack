function markerSwitchFailures(producers, expectedIds, serverId, switchKind, lateId) {
  const failures = [];
  if (!expectedIds.includes(serverId)) failures.push(`server ${serverId} missing from expected producers`);
  for (const id of expectedIds) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    const changes = rows.filter(row => row.kind === switchKind && row.fields[0] === 'markers');
    const states = changes.map(row => row.fields[1]);
    if (states.length !== 2 || states[0] !== '0' || states[1] !== '1') {
      failures.push(`${id}: expected markers off then on, got ${JSON.stringify(states)}`);
      continue;
    }
    const off = rows.indexOf(changes[0]);
    const on = rows.indexOf(changes[1]);
    const during = rows.slice(off + 1, on);
    const leaked = during.find(row => [21, 22, 23].includes(row.kind));
    if (leaked) failures.push(`${id}: marker kind ${leaked.kind} while off`);
    for (const [phase, window] of [['before', rows.slice(0, off)], ['during', during], ['after', rows.slice(on + 1)]]) {
      if (id === lateId && phase === 'before') {
        const early = window.find(row => [0, 21, 22, 23].includes(row.kind));
        if (early) failures.push(`${id}: kind ${early.kind} before initial marker state`);
        continue;
      }
      if (!window.some(row => row.kind === 0)) failures.push(`${id}: no position ${phase} switch interval`);
      if (id !== serverId || phase === 'during') continue;
      const marker = `lcMarker_${phase}`;
      if (!window.some(row => row.kind === 21 && row.fields[0] === marker)) failures.push(`${id}: missing ${marker}`);
    }
  }
  return failures;
}

module.exports = { markerSwitchFailures };
