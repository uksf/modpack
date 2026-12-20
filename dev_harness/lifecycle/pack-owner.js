#!/usr/bin/env node
const fs = require('fs'), path = require('path'), os = require('os');
const { buildMission } = require('./lib/arma');
const { Run } = require('./lib/session');
const { SCENARIOS } = require('./scenarios');
const { packOwnerHeadlessNames } = require('./lib/harness-config');

const USAGE = `usage: node dev_harness/lifecycle/pack-owner.js <scenario> <UKSFTemplate.VR.pbo> <out.pbo> [player true|false]

Packs one scenario mission into a PBO without a run. Scenarios: ${Object.keys(SCENARIOS).join(', ')}`;
const [name, template, out, player = 'false', ...extra] = process.argv.slice(2);
const known = Object.hasOwn(SCENARIOS, name ?? '');
const problem = name === '' ? 'missing scenario name'
  : name && !known ? `unknown scenario: ${name}`
  : player !== 'true' && player !== 'false' ? `player must be true or false, got: ${player}`
  : extra.length ? `unexpected arguments: ${extra.join(' ')}`
  : '';
if (name === '--help' || name === '-h') {
  console.log(USAGE);
} else if (problem || !template || !out) {
  console.error(`${problem ? `error: ${problem}\n\n` : ''}${USAGE}`);
  process.exitCode = 2;
} else {
  pack();
}

function pack() {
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
}
