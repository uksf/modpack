const { tempDir } = require('./tempdirs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

process.env.ARMA = path.join(tempDir('no-arma-'), 'missing');
const { Player } = require('./arma');

function fakePlayer(options) {
  return new Player({ port: 2302, password: 'p', mods: [], log() {}, runToken: 'lcrun-test', ...options });
}

test('a player client is never launched while the previous one runs', { timeout: 10000 }, async () => {
  const player = fakePlayer();
  player.ownedClients = () => [{ pid: 4242 }];
  await assert.rejects(player.launch(), /previous player client still running: 4242/);
});

test('a player client is never launched without the isolated API URL', { timeout: 10000 }, async () => {
  const player = fakePlayer();
  player.ownedClients = () => [];
  await assert.rejects(player.launch(), /refusing to launch the player client without the isolated API URL/);
  assert.equal(player.pid, 0);
});

test('a client that never becomes ready is stopped and gone before the next attempt', { timeout: 10000 }, async () => {
  const rpt = path.join(tempDir('player-rpt-'), 'client.rpt');
  fs.writeFileSync(rpt, 'starting\n');
  const clients = [];
  const runningAtLaunch = [];
  const player = fakePlayer({ readyTimeoutMs: 20, exitTimeoutMs: 1000 });
  player.ownedClients = () => clients.slice();
  let readinessChecks = 0;
  player.alive = () => { readinessChecks++; return clients.some(client => client.pid === player.pid); };
  player.kill = () => { clients.length = 0; player.pid = 0; };
  player.launch = async () => {
    runningAtLaunch.push(clients.length);
    player.pid = 100 + runningAtLaunch.length;
    clients.push({ pid: player.pid });
    player.rpt = rpt;
  };
  await assert.rejects(player.relaunch(), /player client did not become ready three times/);
  assert.equal(readinessChecks, 3);
  assert.deepEqual(runningAtLaunch, [0, 0, 0]);
  assert.deepEqual(clients, []);
});

test('relaunch fails without another attempt when the unready client does not exit', { timeout: 10000 }, async () => {
  const rpt = path.join(tempDir('player-rpt-'), 'client.rpt');
  fs.writeFileSync(rpt, 'starting\n');
  const clients = [];
  let launches = 0;
  const player = fakePlayer({ readyTimeoutMs: 20, exitTimeoutMs: 100 });
  player.ownedClients = () => clients.slice();
  let readinessChecks = 0;
  player.alive = () => { readinessChecks++; return clients.some(client => client.pid === player.pid); };
  player.kill = () => { player.pid = 0; };
  player.launch = async () => {
    launches++;
    player.pid = 201;
    clients.push({ pid: 201 });
    player.rpt = rpt;
  };
  await assert.rejects(player.relaunch(), /player client still running: 201/);
  assert.equal(readinessChecks, 1);
  assert.equal(launches, 1);
});
