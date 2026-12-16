const { tempDir } = require('./tempdirs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Log } = require('./logs');
const SCENARIOS = require('../scenarios-open');

const SEAL_BEGIN = '[UKSF] (telemetry) INFO: seal begin';

test('open-live waits for the client seal after the server begins sealing', { timeout: 20000 }, async () => {
  const out = tempDir('uksf-open-live-');
  const rpt = path.join(out, 'player.rpt');
  fs.writeFileSync(rpt, 'client connected\n');
  const checks = [];
  const order = [];
  const server = {
    text: () => `${SEAL_BEGIN}\n`,
    has: () => true,
    lines: () => [SEAL_BEGIN],
    waitFor: async () => ['match', 'unconfirmed'],
    waitForCount: async pattern => {
      if (pattern.test(SEAL_BEGIN)) {
        order.push('server seal wait');
      }
      return [SEAL_BEGIN];
    },
  };
  const client = new Log('client', () => rpt);
  const read = client.text.bind(client);
  client.text = () => {
    const text = read();
    if (!text.includes('seal begin')) {
      order.push('client seal missed');
      fs.appendFileSync(rpt, `${SEAL_BEGIN}\nseal done producer 3 status sealed done\n`);
    }
    return text;
  };
  const run = {
    player: { rpt },
    scenario: { headlessClients: 1 },
    logs: { server, client },
    stop: async () => {},
    check: (name, pass, detail) => checks.push({ name, pass, detail }),
    headlessClientPids: () => [],
  };
  await SCENARIOS['open-live'].run(run, { out, saveReceiptFile: path.join(out, 'receipt') });
  const seal = checks.find(check => check.name === 'seal starts on phase drain');
  assert.deepEqual(order, ['server seal wait', 'client seal missed']);
  assert.equal(seal.pass, true);
  assert.equal(seal.detail, `server=${SEAL_BEGIN} client=seal begin`);
  assert.equal(checks.find(check => check.name === 'the player seal matched its receipt against the final segment').detail, 'seal done producer 3 status sealed done');
});
