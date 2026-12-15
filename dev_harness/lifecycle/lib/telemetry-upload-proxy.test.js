const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { startSaveProxy } = require('./save-proxy');

test('capture-upload preserves the submitted telemetry bytes and forwards them', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-proxy-test-'));
  let received = '';
  const upstream = http.createServer((request, response) => {
    request.on('data', chunk => { received += chunk; });
    request.on('end', () => { response.writeHead(201); response.end('stored'); });
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const proxy = await startSaveProxy({ listen: 0, target: `http://127.0.0.1:${upstream.address().port}`, mode: 'capture-upload', captureDir: directory });
  try {
    const response = await fetch(`${proxy.url}/telemetry/runs/run/producers/1/segments/2`, { method: 'POST', body: 'abc' });
    assert.equal(response.status, 201);
    assert.equal(await response.text(), 'stored');
    assert.equal(received, 'abc');
    assert.equal(fs.readFileSync(path.join(directory, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'), 'utf8'), 'abc');
  } finally {
    proxy.stop();
    upstream.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
