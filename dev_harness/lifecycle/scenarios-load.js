module.exports = {
  'play-during-load': {
    description: 'A player is admitted and respawns while a pending world cargo load holds readiness',
    scenario: { player: true, headlessClients: 1, holdLoad: true, respawnOnStart: 1, respawnDelay: 1 },
    async run(run) {
      const spawned = await run.logs.server.waitFor(/\[LCLOAD\] spawned (\S+) loaded (true|false)/, 180e3);
      const admitted = run.logs.server.lines(/\[UKSF\] \(persistence\) INFO: play admitted /);
      run.check('player spawns while persistence is still loading', !!spawned && spawned[1] !== 'none' && spawned[2] === 'false', spawned ? spawned[0] : 'no spawn observed before timeout');
      run.check('the spawned player was admitted', !!spawned && admitted.some(line => line.includes(spawned[1])), admitted.join(' | ') || 'no admission');
      const fallback = run.logs.server.lines(/\[UKSF\] \(persistence\) [A-Z]+: admit fallback/);
      run.check('no admission fallback is used', fallback.length === 0, fallback.join(' | ') || 'no fallback');
      await run.stop();
      run.check('server and HC exit after drain', await run.waitForStop(300e3), 'server or HC still running after drain');
    },
  },
};
