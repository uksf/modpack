const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { tempDir } = require('./tempdirs');
const arma = require('./arma');
const childProcess = require('node:child_process');
const { interrupt, runInterruptible } = require('./interrupt');

 test('interrupt unwinds the orphan scenario before shared cleanup', async () => {
  const bare = { pid: 88, created: 'created', commandLine: '-uksfTelemetryLaunch=token lc_orphan_untracked' };
  const server = { pid: 99, created: 'created', commandLine: 'server' };
  let running = [bare, server];
  let waiting;
  const entered = new Promise(resolve => { waiting = resolve; });
  const original = { spawn: childProcess.spawn, armaProcesses: arma.armaProcesses, killIdentity: arma.killIdentity, isRunning: arma.isRunning };
  childProcess.spawn = () => ({ pid: 88, unref() {} });
  arma.armaProcesses = () => running.slice();
  arma.isRunning = pid => running.some(item => item.pid === pid);
  arma.killIdentity = item => { running = running.filter(process => process.pid !== item.pid); if (item.pid === 99) waiting(); return true; };
  try {
    const { SCENARIOS } = require('../scenarios');
    const run = { extraPids: [], ownProcesses: () => running.slice(), note() {} };
    const ctx = { out: tempDir('orphan-test-'), vars: { SERVER_PATH_DEV: path.dirname(process.execPath) }, runToken: 'token', gamePort: 2302,
      api: { url: 'http://localhost', server: async () => ({ processId: 99, headlessClients: [{ processId: 100 }] }) }, focusGuard: { track() {} } };
    const scenario = runInterruptible(() => SCENARIOS.orphans.run(run, ctx));
    await entered;
    interrupt();
    await assert.rejects(scenario, /abort/i);
    assert.deepEqual(running, []);
  } finally {
    Object.assign(arma, { armaProcesses: original.armaProcesses, killIdentity: original.killIdentity, isRunning: original.isRunning });
    childProcess.spawn = original.spawn;
  }
});
