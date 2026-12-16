const { tempDir } = require('./tempdirs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const dir = tempDir('interrupt-test-');
process.env.LIFECYCLE_API_SETTINGS = path.join(dir, 'settings.json');
fs.writeFileSync(process.env.LIFECYCLE_API_SETTINGS, JSON.stringify({ appSettings: { secrets: { tokenKey: 'k'.repeat(64) } } }));
const { interrupt, untilInterrupted } = require('./interrupt');
const { Log } = require('./logs');
const { Api } = require('./api');
const { Player } = require('./arma');

test('after an interrupt the scenario stops at its next step and nothing new starts', { timeout: 10000 }, async () => {
  const rpt = path.join(dir, 'server.rpt');
  fs.writeFileSync(rpt, 'started\n');
  const step = new Log('server', () => rpt).waitFor(/never logged/, 60e3);
  const scenario = untilInterrupted(step);
  interrupt();
  await assert.rejects(scenario, /run interrupted/);
  await assert.rejects(step, /run interrupted; refusing to wait for \/never logged\//);
  const api = new Api({ apiDir: dir, port: 1, out: dir, log() {} });
  await assert.rejects(api.start(), /run interrupted; refusing to start the API/);
  await assert.rejects(api.request('POST', '/gameservers/1/launch'), /run interrupted; refusing to POST \/gameservers\/1\/launch/);
  const player = new Player({ port: 2302, password: 'p', mods: [], log() {}, runToken: 'lcrun-test' });
  await assert.rejects(player.launch(), /run interrupted; refusing to launch the player client/);
  await assert.rejects(untilInterrupted(new Promise(() => {})), /run interrupted/);
});
