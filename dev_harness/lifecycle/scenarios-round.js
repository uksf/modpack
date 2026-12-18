const fs = require('fs');
const { Log } = require('./lib/logs');
const { readRunSegments } = require('./lib/captured');
const { refuelIntervalFailures, refuelSpoolFailures, joinHoldFailures, joinResumeFailures, roundClientRefuelFailures } = require('./lib/capture-round');

const CASE = /\[LCROUND\] \(capture\) INFO: case (\S+) (\[.*\])\s*$/;
const PROJECTILE = /\[LCROUND\] \(capture\) INFO: projectile (\[.*\])\s*$/m;

function casesFrom(lines) {
  const cases = {};
  for (const line of lines) {
    const match = CASE.exec(line);
    if (match) cases[match[1]] = JSON.parse(match[2]);
  }
  return cases;
}

function projectileFailures(values) {
  const [hitBefore, boomBefore, subBefore, hitPaths, pathsCleared, hitPause, boomPause, subPause, childCount, childHandlers, childSeq, pathAfter, childClass] = values;
  const failures = [];
  if (hitBefore !== 1 || boomBefore !== 1 || subBefore !== 1) failures.push(`handlers before pause ${hitBefore} ${boomBefore} ${subBefore}`);
  if (hitPaths !== 1) failures.push(`paths off removed HitPart (${hitPaths})`);
  if (pathsCleared !== 0) failures.push(`paths off left ${pathsCleared} path entries`);
  if (hitPause !== 0 || boomPause !== 0 || subPause !== 0) failures.push(`handlers after pause ${hitPause} ${boomPause} ${subPause}`);
  if (!childCount) failures.push(`no submunition of ${childClass || 'unknown ammo'} during pause`);
  if (childHandlers !== 0) failures.push(`submunition registered ${childHandlers} handlers during pause`);
  if (childSeq !== 0) failures.push(`submunition kept ${childSeq} shot sequences during pause`);
  if (pathAfter !== -1) failures.push(`submunition entered the resumed path sampler at ${pathAfter}`);
  return failures;
}

async function rejoinPlayer(run, readyCount) {
  await run.player.relaunch();
  return run.logs.server.waitForCount(/\[LC\] remoteReady server \S+ client /, readyCount, 300e3);
}

module.exports = {
  'capture-round': {
    description: 'Refuel ticks, off-marker order, a paused join and projectile teardown',
    scenario: { world: 'Altis', headlessClients: 0, player: true, captureRound: true },
    async run(run, ctx) {
      const ready = await run.logs.server.waitFor(/\[LCROUND\] \(capture\) INFO: await-join-1/, 300e3);
      run.check('server finished the projectile and refuel setup', !!ready, 'no await-join-1');
      if (!ready) return;
      const client = new Log('round-client', () => run.player?.rpt);
      await rejoinPlayer(run, 2);
      const held = await client.waitFor(/\[LCROUND\] \(capture\) INFO: sealed-hold (\[.*\])/, 120e3);
      run.check('paused join sealed without handlers', !!held && JSON.parse(held[1])[2] === 0, held ? held[0] : 'no sealed-hold');
      const second = await run.logs.server.waitFor(/\[LCROUND\] \(capture\) INFO: await-join-2/, 120e3);
      run.check('server waited for the second join', !!second, 'no await-join-2');
      await rejoinPlayer(run, 3);
      const done = await run.logs.server.waitFor(/\[LCROUND\] \(capture\) INFO: done/, 180e3);
      run.check('resume join finished', !!done, 'no done');
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running');
      const text = run.logs.server.text();
      const runId = (text.match(/\[LCROUND\] \(capture\) INFO: run (\S+)/) || [])[1];
      const projectile = PROJECTILE.exec(text);
      const projectileValues = projectile ? JSON.parse(projectile[1]) : null;
      run.check('projectile handlers and submunition', !!projectileValues && projectileFailures(projectileValues).length === 0, projectileValues ? projectileFailures(projectileValues).join('; ') : 'no projectile line');
      const producers = runId ? readRunSegments(run, ctx, runId) : [];
      const server = producers.find(producer => producer.producerId === '1');
      const cases = casesFrom(run.logs.server.lines(/\[LCROUND\] \(capture\) INFO: case /));
      const intervalObjects = ['pause-all', 'pause-logistics'].flatMap(name => {
        const value = cases[name];
        if (!value || !server) return [];
        return [{
          name, source: value[0], sourceClass: value[1], sink: value[2], player: value[3],
          pre: value[4], post: value[5], gap: value[6], area: value[7],
        }];
      });
      const intervals = [
        ...['pause-all', 'pause-logistics'].flatMap(name => {
          if (!cases[name]) return [`${name}: case not logged`];
          if (!server) return [`${name}: no server spool`];
          return [];
        }),
        ...intervalObjects.flatMap(interval => refuelIntervalFailures(server ? server.rawRows : [], interval)),
        ...(server ? refuelSpoolFailures(server.rawRows, intervalObjects) : []),
        ...roundClientRefuelFailures(producers),
      ];
      run.check('refuel ticks and off-marker order', intervals.length === 0, intervals.join('; '));
      const join1 = (text.match(/\[LCROUND\] \(capture\) INFO: join1 \S+ (\[.*\])/) || [])[1];
      const join2 = (text.match(/\[LCROUND\] \(capture\) INFO: join2 \S+ (\[.*\])/) || [])[1];
      const holdId = join1 ? String(JSON.parse(join1)[0]) : '';
      const resumeId = join2 ? String(JSON.parse(join2)[0]) : '';
      const hold = producers.find(producer => producer.producerId === holdId);
      const resumed = producers.find(producer => producer.producerId === resumeId);
      const holdFailures = hold ? joinHoldFailures(hold.rawRows) : [`hold producer ${holdId || 'missing'} not in spool`];
      const resumeFailures = resumed ? joinResumeFailures(resumed.rawRows) : [`resume producer ${resumeId || 'missing'} not in spool`];
      run.check('join during pause records the initial off once', holdFailures.length === 0 && resumeFailures.length === 0, [...holdFailures, ...resumeFailures].join('; '));
      fs.writeFileSync(`${ctx.out}/capture-round.json`, JSON.stringify({ projectile: projectileValues, cases, holdId, resumeId, holdFailures, resumeFailures, intervals }, null, 2));
    },
  },
};
