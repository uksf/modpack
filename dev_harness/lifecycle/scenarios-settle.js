const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('./lib/captured');

function moved(rows) {
  const positions = rows.map(row => [+row.fields[1], +row.fields[2], +row.fields[3]]);
  let repeats = 0;
  for (let i = 1; i < positions.length; i++) {
    const [ax, ay, az] = positions[i - 1];
    const [bx, by, bz] = positions[i];
    const distance = Math.hypot(ax - bx, ay - by, az - bz);
    if (distance < 1e-3) repeats += 1;
  }
  return { count: rows.length, repeats, last: positions[positions.length - 1] };
}

module.exports = {
  'capture-settle': {
    description: 'A thrown chemlight or smoke grenade writes kind 32 only while it moves',
    scenario: { world: 'Altis', player: true, captureSettle: true },
    async run(run, ctx) {
      const done = await run.logs.server.waitFor(/\[LCSETTLE\] done (\S+)/, 240e3);
      run.check('settle mission finished', !!done, done ? done[0] : 'no settle result');
      if (!done) return;
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
      const text = run.logs.server.text();
      const runId = text.match(/\[LCSETTLE\] run (\S+)/);
      const producers = readRunSegments(run, ctx, runId ? runId[1] : '');
      const rows = producers.flatMap(producer => producer.rawRows || []);
      const ids = done[1].split(',').filter(Boolean);
      const bySeq = new Map();
      for (const row of rows.filter(row => row.kind === 32)) {
        const seq = String(row.fields[0]);
        if (!bySeq.has(seq)) bySeq.set(seq, []);
        bySeq.get(seq).push(row);
      }
      const scored = [...bySeq.entries()].map(([seq, path]) => ({ seq, ...moved(path) }));
      const tracked = scored.filter(item => item.count > 0);
      run.check('a thrown or placed projectile wrote a kind 32 path', tracked.length > 0, JSON.stringify({ ids, scored }));
      const repeated = tracked.filter(item => item.repeats > 0);
      run.check('kind 32 rows stop when the projectile stops moving', repeated.length === 0, JSON.stringify(repeated));
      fs.writeFileSync(path.join(ctx.out, 'settle-rows.json'), JSON.stringify({ ids, scored }, null, 2));
    },
  },
};
