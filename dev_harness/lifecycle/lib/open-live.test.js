const { tempDir } = require('./tempdirs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const SCENARIOS = require('../scenarios-open');

test('open-live waits for the client seal after the server begins sealing', async () => {
  const out = tempDir('uksf-open-live-');
  const rpt = path.join(out, 'player.rpt');
  fs.writeFileSync(rpt, 'client connected\n');
  const checks = [];
  const server = {
    text: () => '[UKSF] (telemetry) INFO: seal begin\n',
    has: () => true,
    lines: () => ['[UKSF] (telemetry) INFO: seal begin'],
    waitFor: async () => ['match', 'unconfirmed'],
    waitForCount: async () => ['[UKSF] (telemetry) INFO: seal begin'],
  };
  const run = {
    player: { rpt },
    scenario: { headlessClients: 1 },
    logs: { server, client: { waitFor: async () => ['[UKSF] (telemetry) INFO: seal begin'], lines: () => ['seal done producer 1 status sealed done'] } },
    stop: async () => {},
    check: (name, pass) => checks.push({ name, pass }),
    headlessClientPids: () => [],
  };
  const timer = setTimeout(() => fs.appendFileSync(rpt, '[UKSF] (telemetry) INFO: seal begin\n'), 100);
  try {
    await SCENARIOS['open-live'].run(run, { out, saveReceiptFile: path.join(out, 'receipt') });
    assert.equal(checks.find(check => check.name === 'seal starts on phase drain').pass, true);
  } finally {
    clearTimeout(timer);
    fs.rmSync(out, { recursive: true, force: true });
  }
});
