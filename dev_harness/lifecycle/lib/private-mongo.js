const net = require('net');
const { execFileSync } = require('child_process');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function startMongo() {
  const port = await freePort();
  const directory = execFileSync('wsl', ['-e', 'mktemp', '-d', '/tmp/uksf-mongo-XXXXXX'], { encoding: 'utf8' }).trim();
  if (!/^\/tmp\/uksf-mongo-[a-zA-Z0-9]+$/.test(directory)) throw new Error(`unexpected Mongo directory ${directory}`);
  try {
    execFileSync('wsl', ['-e', 'mongod', '--fork', '--dbpath', directory, '--logpath', `${directory}/mongo.log`, '--bind_ip', '127.0.0.1', '--port', String(port), '--replSet', 'lifecycle'], { encoding: 'utf8', timeout: 60000 });
  } catch (error) {
    let detail = '';
    try { detail = execFileSync('wsl', ['-e', 'cat', `${directory}/mongo.log`], { encoding: 'utf8' }).slice(-4000); } catch {}
    execFileSync('wsl', ['-e', 'rm', '-rf', '--', directory]);
    throw new Error(`private Mongo on port ${port} failed: ${error.message} ${detail}`);
  }
  return { directory, port, uri: `mongodb://127.0.0.1:${port}/?directConnection=true` };
}

function stopMongo(mongo) {
  if (!mongo) return;
  try {
    execFileSync('wsl', ['-e', 'mongod', '--shutdown', '--dbpath', mongo.directory], { encoding: 'utf8', timeout: 30000 });
  } finally {
    execFileSync('wsl', ['-e', 'rm', '-rf', '--', mongo.directory]);
  }
}

module.exports = { startMongo, stopMongo };
