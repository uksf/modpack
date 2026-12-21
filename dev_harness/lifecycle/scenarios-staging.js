const { afterShutdown } = require('../../tests/lifecycle/checks');

module.exports = {
  'disconnect-before-spawn': {
    description: 'A stored player disconnects from the respawn screen without overwriting their record',
    scenario: { player: true, headlessClients: 1, stagingProbe: true, respawnOnStart: 1, respawnDelay: 1 },
    async run(run, ctx) {
      const spawned = await run.logs.server.waitFor(/\[LCSTAGE\] spawned (\S+)/, 180e3);
      run.check('first connection spawns', !!spawned && spawned[1] === run.playerUid, spawned ? spawned[0] : 'first player did not spawn');
      run.player.kill();
      const played = await run.logs.server.waitFor(/\[LCSTAGE\] disconnect (\S+) in-play (true|false)/, 60e3);
      run.check('disconnect after spawn is marked in play', !!played && played[1] === run.playerUid && played[2] === 'true', played ? played[0] : 'no first disconnect');
      await run.stop();
      const before = await afterShutdown(run, ctx, { boxes: 0 });
      const saved = before && before.players && before.players[run.playerUid];
      run.scenario.staging = true;
      run.scenario.respawnDelay = 180;
      await run.relaunch('spawned');
      const admitted = await run.logs.server.waitFor(new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): play admitted ${run.playerUid} `), 90e3);
      run.check('stored player is admitted again', !!admitted, admitted ? admitted[0] : 'no second admission');
      run.player.kill();
      const staging = await run.logs.server.waitFor(/\[LCSTAGE\] disconnect (\S+) in-play (true|false)/, 90e3);
      run.check('second connection disconnects before spawn', !!staging && staging[1] === run.playerUid && staging[2] === 'false', staging ? staging[0] : 'no staging disconnect');
      await run.stop();
      const after = await afterShutdown(run, ctx, { boxes: 0 });
      const restored = after && after.players && after.players[run.playerUid];
      run.check('stored player record is unchanged after staging disconnect', !!saved && JSON.stringify(saved) === JSON.stringify(restored), `before ${JSON.stringify(saved)} after ${JSON.stringify(restored)}`);
    },
  },
};
