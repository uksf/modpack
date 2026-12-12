const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

function startReceipt(port, logFile) {
  const hits = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = req.url || '';
      hits.push(`${req.method} ${url}`);
      if (logFile) fs.appendFileSync(logFile, `${req.method} ${url}\n`);
      if (req.method === 'POST' && /\/telemetry\/runs\/[^/]+\/producers\/?$/.test(url)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"token":"live-token"}');
        return;
      }
      const parts = url.split('/').filter(Boolean);
      if (req.method === 'PUT' && parts[0] === 'telemetry' && parts[1] === 'runs' && parts[5] === 'segments') {
        const sha = req.headers['x-uksf-sha256'] || crypto.createHash('sha256').update(body).digest('hex');
        const receipt = {
          status: 'committed',
          sha256: sha,
          run: parts[2],
          producer: Number(parts[4]),
          segNo: Number(parts[6]),
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(receipt));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${port}`,
        hits,
        stop() { server.close(); },
      });
    });
  });
}

module.exports = { startReceipt };
