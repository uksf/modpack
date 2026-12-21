const fs = require('fs');
const path = require('path');
const { storedSegment } = require('../../tests/statistics/stored-segment');

module.exports = {
  'packaged-upload': {
    description: 'A packaged extension upload matches the isolated API archive and acknowledged segment',
    scenario: { world: 'VR', headlessClients: 1, player: true, objects: 5, saveProxy: 'capture-upload' },
    async run(run, ctx) {
      await run.stop();
      run.check('server and HC exited after upload', await run.waitForStop(300000));
      const seal = run.logs.server.text().match(/seal done producer 1 status sealed done[^\r\n]*final \["([^"]+)","([^"]+)",(\d+),"([a-f0-9]{64})"\]/);
      run.check('dedicated extension received a final-segment seal receipt', !!seal, seal ? seal[0] : 'no final-segment seal receipt');
      if (!seal) return;
      const [, runId, producerId, segmentNumber, hash] = seal;
      const upload = path.join(ctx.uploadCaptureDir, hash);
      const bytes = fs.existsSync(upload) ? fs.readFileSync(upload) : null;
      const stored = bytes && storedSegment(ctx.api.extraEnv.Telemetry__StorageRoot, bytes);
      const indexed = ctx.db('telemetry-segments', { runId }).some(row => String(row.producerId) === producerId && String(row.segNo) === segmentNumber && row.sha256 === hash);
      run.check('API archived the exact uploaded segment and indexed its receipt identity', !!stored && stored.hash === hash && indexed, JSON.stringify({ runId, producerId, segmentNumber, hash, bytes: bytes?.length || 0, indexed }));
    },
  },
};
