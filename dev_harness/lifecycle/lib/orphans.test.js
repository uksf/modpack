const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { tempDir } = require('./tempdirs');
const arma = require('./arma');
const childProcess = require('node:child_process');

test('orphans passes once the API stops and prunes the HC of the crashed server while the untracked process runs', { timeout: 20000 }, async () => {
  const bare = { pid: 88, created: 'created', commandLine: '-uksfTelemetryLaunch=token lc_orphan_untracked' };
  const server = { pid: 99, created: 'created', commandLine: 'server' };
  const hc = { pid: 100, created: 'created', commandLine: 'hc -client' };
  let running = [bare, server, hc];
  let polls = 0;
  const killed = [];
  const original = { spawn: childProcess.spawn, armaProcesses: arma.armaProcesses, killIdentity: arma.killIdentity, isRunning: arma.isRunning };
  childProcess.spawn = () => ({ pid: 88, unref() {} });
  arma.armaProcesses = () => running.slice();
  arma.isRunning = pid => running.some(item => item.pid === pid);
  arma.killIdentity = item => { killed.push(item.pid); running = running.filter(process => process.pid !== item.pid); return true; };
  try {
    const { SCENARIOS } = require('../scenarios');
    const checks = new Map();
    const run = { extraPids: [], ownProcesses: () => running.slice(), note() {}, check: (name, pass) => checks.set(name, !!pass) };
    const serverRecord = async () => {
      polls++;
      if (polls === 2) running = running.filter(process => process.pid !== 100);
      return { processId: 99, headlessClients: polls < 2 ? [{ processId: 100 }] : [] };
    };
    const ctx = { out: tempDir('orphans-test-'), vars: { SERVER_PATH_DEV: path.dirname(process.execPath) }, runToken: 'token', gamePort: 2302,
      api: { url: 'http://localhost', server: serverRecord }, focusGuard: { track() {} } };
    await SCENARIOS.orphans.run(run, ctx);
    assert.deepEqual(Object.fromEntries(checks), {
      'dedicated server is gone': true,
      'the API stops the HC of its crashed server': true,
      'the stopped HC is pruned from its row': true,
      'untracked process is left alone': true,
    });
    assert.deepEqual(killed, [99, 88]);
  } finally {
    Object.assign(arma, { armaProcesses: original.armaProcesses, killIdentity: original.killIdentity, isRunning: original.isRunning });
    childProcess.spawn = original.spawn;
  }
});
