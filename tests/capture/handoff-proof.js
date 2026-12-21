const { failClosed } = require('./evidence');

function captureHandoff(text, producers) {
  const ready = text.match(/\[LCHANDOFF\] ready (\S+) (\S+) (\S+) (\d+) (\d+)/);
  const finished = text.match(/\[LCHANDOFF\] finish (true|false) ([\d.]+)/);
  const afterReady = ready ? text.split(ready[0]).slice(1).join(ready[0]) : text;
  const suppressed = afterReady.split(/\r?\n/).filter(line => /\[LCHANDOFF\] capture-local-suppressed \S+ true/.test(line));
  const serial = text.match(/\[LCHANDOFF\] serial-before (-?\d+) (-?\d+)/);
  const pairs = [
    failClosed('two infantry are owned by the HC', !!ready && ready[4] === ready[5] && +ready[5] > 2, ready ? ready[0] : 'no HC ownership setup'),
    failClosed('server fires and kills at takeover', /\[LCHANDOFF\] events/.test(text) && !!finished && finished[1] === 'false', finished ? finished[0] : 'no takeover events'),
    failClosed('both capture Local handlers are suppressed before takeover', suppressed.length === 2, suppressed.join(' | ') || 'Local handlers were not suppressed'),
    failClosed('both units are untracked immediately before the events', !!serial && +serial[1] < 0 && +serial[2] < 0, serial ? serial[0] : 'no pre-event serials'),
  ];
  if (!ready || ready[4] !== ready[5]) return pairs;
  const server = producers.find(producer => producer.producerId === '1');
  const rows = server ? server.rawRows : [];
  for (const [label, id, kind] of [['shooter', ready[1], 1], ['casualty', ready[2], 4]]) {
    const relevant = rows.filter(row => [12, 14, kind].includes(row.kind) && row.fields[0] === id);
    const tail = relevant.slice(-3).map(row => row.kind);
    const eventsForId = relevant.filter(row => row.kind === kind);
    pairs.push(failClosed(`${label} has one event after claim and identity`, eventsForId.length === 1 && JSON.stringify(tail) === JSON.stringify([12, 14, kind]), JSON.stringify(relevant.map(row => ({ kind: row.kind, fields: row.fields })))));
    const old = producers.filter(producer => producer.producerId !== '1').flatMap(producer => producer.rawRows.filter(row => row.kind === kind && row.fields[0] === id));
    pairs.push(failClosed(`${label} event is absent from the old producer`, old.length === 0, JSON.stringify(old.map(row => row.fields))));
  }
  const shot = rows.find(row => row.kind === 1 && row.fields[0] === ready[1]);
  const hits = shot ? rows.filter(row => row.kind === 2 && row.fields[0] === shot.fields[1] && row.fields[1] === ready[3]) : [];
  pairs.push(failClosed('shot sequence joins a hit on the target', hits.length > 0, JSON.stringify(hits.map(row => row.fields))));
  return pairs;
}

module.exports = { captureHandoff };
