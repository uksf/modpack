const fs = require('fs');
const path = require('path');
const { readRunSegments } = require('../../tests/capture/captured');
const { settleChecks } = require('../../tests/capture/settle-check');

const SIGNAL = /\[LCSETTLE\] \(capture\) INFO: (done|fail) ([^\r\n]*)/;

module.exports = {
  'capture-settle': {
    description: 'A thrown chemlight writes kind 32 only while it moves',
    scenario: { world: 'Altis', player: true, captureSettle: true },
    async run(run, ctx) {
      const signal = await run.logs.server.waitFor(SIGNAL, 240e3);
      run.check('settle mission signalled', !!signal, signal ? signal[0] : 'no settle signal');
      if (!signal) return;
      await run.stop();
      run.check('server exits after drain', await run.waitForStop(180e3), 'server still running after drain');
      const text = run.logs.server.text();
      const runId = text.match(/\[LCSETTLE\] \(capture\) INFO: run (\S+)/);
      const producers = readRunSegments(run, ctx, runId ? runId[1] : '');
      const checks = settleChecks(text, producers);
      for (const [name, ok, detail] of checks) run.check(name, ok, detail);
      fs.writeFileSync(path.join(ctx.out, 'settle-rows.json'), JSON.stringify(checks, null, 2));
    },
  },
};
