const test = require('node:test');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startSaveProxy } = require('./save-proxy');
const { tempDir } = require('./tempdirs');

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

test('a protocol-3 persistence save is forwarded and answered with an empty 200', async () => {
  const seen = [];
  const upstream = await listen((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      seen.push({ url: req.url, protocol: req.headers['x-uksf-protocol'], body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"status":"committed","saveId":"abc","sha256":"def"}');
    });
  });
  const dir = tempDir('save-proxy-');
  const receiptFile = path.join(dir, 'receipt.log');
  const requestFile = path.join(dir, 'request.log');
  const proxy = await startSaveProxy({ listen: 0, target: `http://127.0.0.1:${upstream.port}`, mode: 'stub', receiptFile, requestFile });
  const save = await fetch(`${proxy.url}/gameservers/events`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain', 'x-uksf-protocol': '3' },
    body: '["persistence_save",[["key","k"]]]',
  });
  const other = await fetch(`${proxy.url}/gameservers/events`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain', 'x-uksf-protocol': '2' },
    body: '["mission_ended",[]]',
  });
  proxy.stop();
  upstream.server.close();
  const receipt = fs.readFileSync(receiptFile, 'utf8').trim();
  const requests = fs.readFileSync(requestFile, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  if (JSON.stringify(requests) !== JSON.stringify(['["persistence_save",[["key","k"]]]'])) throw new Error(JSON.stringify(requests));
  if (save.status !== 200 || await save.text() !== '') throw new Error(`stub status ${save.status}`);
  if (other.status !== 200 || await other.text() !== '{"status":"committed","saveId":"abc","sha256":"def"}') throw new Error('non-save was stubbed');
  if (seen.length !== 2 || seen[0].protocol !== '3' || !seen[0].body.includes('persistence_save')) throw new Error(JSON.stringify(seen));
  if (receipt !== '{"status":"committed","saveId":"abc","sha256":"def"}') throw new Error(receipt);
});

test('a held persistence save reaches the API only after release', async () => {
  const seen = [];
  const upstream = await listen((req, res) => {
    req.resume();
    req.on('end', () => {
      seen.push(req.url);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"status":"committed"}');
    });
  });
  const dir = tempDir('save-proxy-hold-');
  const proxy = await startSaveProxy({ listen: 0, target: `http://127.0.0.1:${upstream.port}`, mode: 'hold-save', receiptFile: path.join(dir, 'receipt.log') });
  const save = fetch(`${proxy.url}/gameservers/save`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain', 'x-uksf-protocol': '3' },
    body: '["persistence_save",[]]',
  });
  for (let attempt = 0; attempt < 50 && proxy.heldSaves() === 0; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
  const other = await fetch(`${proxy.url}/gameservers/events`, { method: 'POST', headers: { 'x-uksf-protocol': '2' }, body: '["mission_ended",[]]' });
  const beforeRelease = [...seen];
  proxy.releaseSave();
  const response = await save;
  const text = await response.text();
  proxy.stop();
  upstream.server.close();
  if (proxy.heldSaves() !== 1) throw new Error(`held ${proxy.heldSaves()}`);
  if (other.status !== 200 || JSON.stringify(beforeRelease) !== JSON.stringify(['/gameservers/events'])) throw new Error(`before release ${JSON.stringify(beforeRelease)}`);
  if (text !== '{"status":"committed"}' || JSON.stringify(seen) !== JSON.stringify(['/gameservers/events', '/gameservers/save'])) throw new Error(`after release ${text} ${JSON.stringify(seen)}`);
});
