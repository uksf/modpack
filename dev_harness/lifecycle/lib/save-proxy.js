const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function startSaveProxy({ listen, target, mode, receiptFile, requestFile, captureDir }) {
  let tokenHeld = mode === 'hold-token';
  let heldTokenRequests = 0;
  let heldSaves = 0;
  let releaseSave;
  const saveReleased = new Promise(resolve => { releaseSave = resolve; });
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', async () => {
      const body = Buffer.concat(chunks);
      if (tokenHeld && req.method === 'POST' && /^\/telemetry\/runs\/[^/]+\/producers$/.test(req.url)) {
        heldTokenRequests++;
        res.writeHead(503, { 'content-type': 'text/plain' });
        res.end('token issuance held by lifecycle harness');
        return;
      }
      if (mode === 'capture-upload' && /^\/telemetry\/runs\/[^/]+\/producers\/[^/]+\/segments\/\d+$/.test(req.url)) {
        fs.mkdirSync(captureDir, { recursive: true });
        const hash = crypto.createHash('sha256').update(body).digest('hex');
        fs.writeFileSync(path.join(captureDir, hash), body);
      }
      if (mode === 'hold-save' && req.headers['x-uksf-protocol'] === '3' && body.includes('persistence_save')) {
        heldSaves++;
        await saveReleased;
      }
      const headers = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (key === 'host' || key === 'content-length' || key === 'transfer-encoding') continue;
        headers[key] = value;
      }
      const upstream = await fetch(`${target}${req.url}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
      });
      const upBody = Buffer.from(await upstream.arrayBuffer());
      const anySave = body.includes('persistence_save');
      const save = req.headers['x-uksf-protocol'] === '3' && anySave;
      if (save) fs.appendFileSync(receiptFile, `${upBody.toString('utf8')}\n`);
      if (anySave && requestFile) fs.appendFileSync(requestFile, `${JSON.stringify(body.toString('utf8'))}\n`);
      if (save && mode === 'stub') {
        res.writeHead(200);
        res.end();
        return;
      }
      const type = upstream.headers.get('content-type');
      res.writeHead(upstream.status, type ? { 'content-type': type } : {});
      res.end(upBody);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listen, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}`,
      releaseToken() { tokenHeld = false; },
      heldTokenRequests() { return heldTokenRequests; },
      heldSaves() { return heldSaves; },
      releaseSave() { releaseSave(); },
      stop() { server.close(); },
    }));
  });
}

module.exports = { startSaveProxy };
