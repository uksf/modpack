const http = require('http');
const fs = require('fs');

function startSaveProxy({ listen, target, mode, receiptFile, requestFile }) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', async () => {
      const body = Buffer.concat(chunks);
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
      stop() { server.close(); },
    }));
  });
}

module.exports = { startSaveProxy };
