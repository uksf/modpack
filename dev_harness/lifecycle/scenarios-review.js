module.exports = {
  'review-probes': {
    description: 'Persistence capture deadline, fallback cap and staged partial regression probes',
    scenario: { player: false, headlessClients: 1, reviewProbe: true },
    async run(run) {
      const done = await run.logs.server.waitFor(/\[LC\] reviewDone/, 120e3);
      run.check('review probes finished', !!done);
      for (const name of ['reviewFallback', 'reviewDeadline', 'reviewCapture_deadline', 'reviewCapture_phase', 'reviewReset_deadline', 'reviewReset_phase', 'reviewMissingPartial']) {
        run.check(name, run.logs.server.lines(new RegExp(`\\[LC\\] ${name} server .* true`)).length === 1);
      }
      await run.stop();
    },
  },
};
