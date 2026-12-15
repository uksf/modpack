module.exports = {
  'sampler-ring': {
    description: 'Run the 2,000 and 4,000 entry sampler ring timing and scheduling checks on the dedicated server',
    scenario: { objects: 0, samplerRing: true },
    async run(run) {
      const result = await run.logs.server.waitFor(/\[LC\] samplerResult \[true,\[\],/i, 180000);
      const log = run.logs.server.text();
      run.check('sampler ring timing and scheduling checks passed', !!result, (log.match(/\[LC\] sampler(?:Result|Line)[^\r\n]*/g) || []).join(' | ') || 'no sampler result');
      await run.stop();
      run.check('server and HC exited', await run.waitForStop(300000));
    },
  },
};
