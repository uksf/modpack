#!/usr/bin/env node
const fs = require('fs'), path = require('path'), os = require('os');
const { buildMission } = require('./lib/arma');
const { Run } = require('./lib/session');
const { SCENARIOS } = require('./scenarios');
const { packOwnerHeadlessNames } = require('./lib/harness-config');

const [name, template, out, player = 'false'] = process.argv.slice(2);
if (!SCENARIOS[name] || !template || !out) {
  console.error('usage: node pack-owner.js <scenario> <UKSFTemplate.VR.pbo> <out.pbo> [player true|false]');
  process.exit(2);
}
const missions = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-owner-'));
try {
  fs.copyFileSync(template, path.join(missions, 'UKSFTemplate.VR.pbo'));
  const run = new Run({ hcNames: packOwnerHeadlessNames }, { name, persistenceKey: `lc_${name.replace(/-/g, '_')}_${Date.now().toString(36)}`, ...SCENARIOS[name].scenario, player: player === 'true' });
  const pbo = buildMission(missions, run.scenario);
  fs.copyFileSync(path.join(missions, pbo), out);
  console.log(JSON.stringify(run.scenario));
} finally {
  fs.rmSync(missions, { recursive: true, force: true });
}
