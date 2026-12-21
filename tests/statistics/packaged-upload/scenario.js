const fs = require('fs');
const path = require('path');
const { requireCapability, stopAndRead } = require('../../capture/session');
const { archiveDir, failClosed } = require('../../capture/evidence');
const { storedSegment } = require('../stored-segment');

const FINAL = /seal done producer 1 status sealed done[^\r\n]*final \["([^"]+)","([^"]+)",(\d+),"([a-f0-9]{64})"\]/;

module.exports = async function scenario(run) {
  requireCapability(run, 'find', 'scoped Mongo reads of telemetrySegments');
  const proxy = run.proxy;
  const captureDir = proxy && proxy.captureDir;
  const { text } = await stopAndRead(run, '');
  const seal = text.match(FINAL);
  run.assert('packaged-upload: dedicated extension received a final-segment seal receipt', seal ? 'ok' : 'no final-segment seal receipt', 'ok');
  if (!seal) return;
  if (!captureDir) {
    run.assert('packaged-upload: API archived the exact uploaded segment and indexed its receipt identity', 'runner proxy has no captureDir: lib/proxy.js summary() drops the request body', 'ok');
    return;
  }
  const [, runId, producerId, segmentNumber, hash] = seal;
  const upload = path.join(captureDir, hash);
  const bytes = fs.existsSync(upload) ? fs.readFileSync(upload) : null;
  const stored = bytes && storedSegment(archiveDir(text), bytes);
  const indexed = (await run.find('telemetrySegments', { runId })).some(row => String(row.producerId) === producerId && String(row.segNo) === segmentNumber && row.sha256 === hash);
  const [name, actual, expected] = failClosed('API archived the exact uploaded segment and indexed its receipt identity', !!stored && stored.hash === hash && indexed, JSON.stringify({ runId, producerId, segmentNumber, hash, bytes: bytes ? bytes.length : 0, indexed }));
  run.assert(`packaged-upload: ${name}`, actual, expected);
};
