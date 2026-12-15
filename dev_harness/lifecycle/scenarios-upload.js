const fs = require('fs');
const path = require('path');
const { storedSegment } = require('./lib/upload-smoke');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function segments(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) return segments(file);
    return entry.name.endsWith('.seg.gz') ? [file] : [];
  });
}

module.exports = {
  'packaged-upload': {
    description: 'A sealed segment from the packaged extension is uploaded to the isolated API and removed after receipt',
    scenario: { world: 'VR', headlessClients: 1, player: true, objects: 5 },
    async run(run, ctx) {
      await run.stop();
      ctx.api.stop();
      const spool = path.join(ctx.vars.SERVER_PATH_DEV, 'uksf_telemetry');
      let file;
      const deadline = Date.now() + 120000;
      while (!file && Date.now() < deadline) {
        file = segments(spool).find(candidate => candidate.split(path.sep).includes('dedi'));
        if (!file) await sleep(100);
      }
      const bytes = file ? fs.readFileSync(file) : null;
      run.check('packaged extension sealed a dedicated-server segment while API was down', !!bytes, file || 'no segment');
      await ctx.api.start();
      if (!bytes) return;
      let receipt;
      const uploadDeadline = Date.now() + 90000;
      while (!receipt && Date.now() < uploadDeadline) {
        const stored = storedSegment(ctx.api.extraEnv.Telemetry__StorageRoot, bytes);
        if (stored && !fs.existsSync(file)) receipt = stored;
        if (!receipt) await sleep(250);
      }
      run.check('isolated API stored identical segment bytes and extension removed the spool file after receipt', !!receipt, receipt ? JSON.stringify(receipt) : `no matching archive and spool removal for ${file}`);
      run.check('server and HC exited after upload', await run.waitForStop(300000));
    },
  },
};
