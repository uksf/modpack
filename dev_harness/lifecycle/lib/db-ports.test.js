const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const test = require('node:test');
const { spawnSync } = require('child_process');

const python = process.platform === 'win32' ? 'python' : 'python3';
const hasPymongo = spawnSync(python, ['-c', 'import pymongo']).status === 0;
const hasMongod = !spawnSync('mongod', ['--version']).error;
const db = path.join(__dirname, 'db.py');
const DEV = { name: 'Dev', port: 2412, apiPort: 7101, numberHeadlessClients: 2, mods: [], environment: 0, serverOption: 0, status: {} };
const OTHER = { ...DEV, name: 'Other', port: 2452, apiPort: 7200, numberHeadlessClients: 1 };
const DEV_REFUSAL = (port, apiPort) => `test server ports ${port}/${apiPort} collide with server Dev (2412/7101)`;
const CASES = [
  ['the default game port', 2412, 7300, 0, DEV_REFUSAL(2412, 7300)],
  ['the default server API port with no headless client', 2500, 7100, 0, null],
  ['the default server API port with one headless client', 2500, 7100, 1, DEV_REFUSAL(2500, 7100)],
];

function freePort() {
  return new Promise(resolve => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function loopbackWorks() {
  return new Promise(resolve => {
    const server = net.createServer(socket => socket.end()).listen(0, '127.0.0.1', () => {
      const client = net.connect(server.address().port, '127.0.0.1');
      const finish = ok => { client.destroy(); server.close(); resolve(ok); };
      client.setTimeout(2000, () => finish(false));
      client.on('connect', () => finish(true)).on('error', () => finish(false));
    });
  });
}

test('insert-server refuses the Dev game port and a server API range that overlaps Dev once it holds a headless client', { skip: hasPymongo ? false : `pymongo is not importable by ${python}` }, () => {
  const script = `
import json, sys
sys.path.insert(0, sys.argv[1])
import db

class Inserted:
    inserted_id = "6a0000000000000000000001"

class Servers:
    def __init__(self, records):
        self.records = records
    def find_one(self, query):
        return next((record for record in self.records if record["name"] == query["name"]), None)
    def find(self):
        return list(self.records)
    def insert_one(self, fields):
        return Inserted()

class Database:
    def __init__(self, records):
        self.gameServers = Servers(records)

results = []
for port, api_port, headless_clients in json.loads(sys.argv[3]):
    try:
        db.insert_test_server(Database(json.loads(sys.argv[2])), sys.argv[1], None, port, api_port, headless_clients, "LifecycleTest-ports")
        results.append(None)
    except SystemExit as refusal:
        results.append(str(refusal))
print(json.dumps(results))
`;
  const result = spawnSync(python, ['-B', '-', __dirname, JSON.stringify([DEV]), JSON.stringify(CASES.map(([, port, apiPort, headlessClients]) => [port, apiPort, headlessClients]))], { input: script, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), CASES.map(([, , , , refusal]) => refusal));
});

test('initialise copies only Dev from a source that holds Dev and a second record', { skip: process.platform === 'win32' ? 'the fixture uses mongod --fork, which Windows mongod does not support' : !hasPymongo || !hasMongod ? 'needs mongod and pymongo' : false, timeout: 120e3 }, async (t) => {
  if (!await loopbackWorks()) return t.skip('loopback TCP connections are blocked on this host');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'db-ports-'));
  const directories = [];
  t.after(() => {
    for (const directory of directories) spawnSync('mongod', ['--shutdown', '--dbpath', directory]);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const startMongo = async (name, extra) => {
    const port = await freePort();
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    const started = spawnSync('mongod', ['--dbpath', directory, '--bind_ip', '127.0.0.1', '--port', String(port), '--fork', '--logpath', path.join(root, `${name}.log`), ...extra], { encoding: 'utf8', timeout: 60e3 });
    assert.equal(started.status, 0, `mongod ${name} did not start: ${started.stdout}${started.stderr}`);
    directories.push(directory);
    return port;
  };
  const sourcePort = await startMongo('source', []);
  const targetPort = await startMongo('target', ['--replSet', 'lifecycle']);
  const seed = spawnSync(python, ['-', `mongodb://127.0.0.1:${sourcePort}/?directConnection=true`, JSON.stringify([DEV, OTHER])], { encoding: 'utf8', input: `
import json, sys
from pymongo import MongoClient
source = MongoClient(sys.argv[1])["devLocal"]
source.units.insert_one({"branch": 0, "callsign": "Harness", "members": []})
source.gameServers.insert_many(json.loads(sys.argv[2]))
` });
  assert.equal(seed.status, 0, seed.stderr);
  const settings = path.join(root, 'settings.json');
  fs.writeFileSync(settings, JSON.stringify({ appSettings: { connectionStrings: { database: `mongodb://127.0.0.1:${sourcePort}/devLocal?directConnection=true` } } }));
  const env = { ...process.env, LIFECYCLE_DB_NAME: 'lifecycle_ports', LIFECYCLE_DB_URI: `mongodb://127.0.0.1:${targetPort}/?directConnection=true` };
  const call = (operation, args = {}) => spawnSync(python, [db, settings, operation, JSON.stringify(args)], { encoding: 'utf8', env });
  const initialised = call('initialise');
  assert.equal(initialised.status, 0, initialised.stderr);
  const otherPorts = call('insert-server', { uksf: root, modRoot: null, port: OTHER.port, apiPort: OTHER.apiPort, headlessClients: 1, name: 'LifecycleTest-other' });
  assert.equal(otherPorts.status, 0, otherPorts.stderr);
  const devPorts = call('insert-server', { uksf: root, modRoot: null, port: DEV.port, apiPort: 7300, headlessClients: 0, name: 'LifecycleTest-dev' });
  assert.equal(devPorts.stderr.trim(), DEV_REFUSAL(DEV.port, 7300));
});
