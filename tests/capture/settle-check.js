function settleChecks(text, producers) {
  const shot = text.match(/\[LCSETTLE\] \(capture\) INFO: shot (\S+) (\S+) (\S+) (\S+)/);
  const failed = text.match(/\[LCSETTLE\] \(capture\) INFO: fail ([^\r\n]*)/);
  const checks = [['a unit threw a tracked projectile that came to rest and stayed', !!shot && !failed, failed ? failed[1] : shot ? shot[0] : 'no shot line']];
  if (!shot) return checks;
  const [, producerId, seq, ammo] = shot;
  const producer = producers.find(item => String(item.producerId) === producerId);
  const rows = producer ? producer.rawRows || [] : [];
  const isSeq = row => +row.fields[0] === +seq;
  const marker = name => rows.findIndex(row => row.kind === 8 && row.fields[0] === name && +row.fields[1] === +seq);
  const rest = marker('lcSettleRest');
  const quiet = marker('lcSettleQuiet');
  const flight = rows.slice(0, rest < 0 ? rows.length : rest).filter(row => row.kind === 32 && isSeq(row));
  let moves = 0;
  let repeats = 0;
  const steps = [];
  for (let i = 1; i < flight.length; i++) {
    const step = Math.hypot(...[1, 2, 3].map(index => +flight[i].fields[index] - +flight[i - 1].fields[index]));
    steps.push(+step.toFixed(5));
    if (step === 0) repeats++; else moves++;
  }
  const later = rest < 0 ? [] : rows.slice(rest + 1).filter(row => row.kind === 32 && isSeq(row));
  const detail = JSON.stringify({ producerId, seq, ammo, producer: !!producer, flight: flight.length, moves, repeats, rest, quiet, later: later.length, lastSteps: steps.slice(-8) });
  checks.push([`shot ${seq} from producer ${producerId} wrote kind 32 at several moving positions before rest`, rest >= 0 && moves >= 3 && repeats === 0, detail]);
  checks.push([`shot ${seq} wrote no kind 32 row after rest, across the quiet interval`, rest >= 0 && quiet > rest && later.length === 0, detail]);
  return checks;
}

module.exports = { settleChecks };
