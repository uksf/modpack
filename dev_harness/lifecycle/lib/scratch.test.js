const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'scratch-test-'));
process.env.UKSF_LIFECYCLE_SERVER = path.join(base, 'fixed', 'server');
const { stage, clearMissions } = require('./scratch');

test('stage reuses one server folder across run roots and keeps run files per root', (t) => {
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const source = path.join(base, 'source');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'arma3server_x64.exe'), 'exe');
  fs.mkdirSync(path.join(source, 'userconfig'));
  fs.writeFileSync(path.join(source, 'userconfig', 'cba_settings.sqf'), 'old');
  const template = path.join(base, 'UKSFTemplate.VR.pbo');
  fs.writeFileSync(template, 'template');
  const first = stage(source, null, template, path.join(base, 'run-a'));
  const created = path.join(first.missions, 'LifecycleTest-a.VR.pbo');
  fs.writeFileSync(created, 'mission');
  clearMissions([created]);
  fs.rmSync(first.root, { recursive: true, force: true });
  assert.equal(fs.readFileSync(path.join(first.server, 'arma3server_x64.exe'), 'utf8'), 'exe');
  assert.equal(fs.readFileSync(path.join(first.server, 'userconfig', 'cba_settings.sqf'), 'utf8'), 'old');
  fs.writeFileSync(path.join(source, 'arma3server_x64.exe'), 'new');
  fs.writeFileSync(path.join(source, 'userconfig', 'cba_settings.sqf'), 'new');
  const second = stage(source, null, template, path.join(base, 'run-b'));

  assert.equal(first.server, path.join(base, 'fixed', 'server'));
  assert.equal(second.server, first.server);
  assert.equal(second.missions, path.join(base, 'fixed', 'server', 'MPMissions'));
  assert.deepEqual(fs.readdirSync(second.missions), ['UKSFTemplate.VR.pbo']);
  assert.equal(fs.readFileSync(path.join(second.server, 'arma3server_x64.exe'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(path.join(second.server, 'userconfig', 'cba_settings.sqf'), 'utf8'), 'new');
  assert.equal(second.profiles, path.join(base, 'run-b', 'profiles'));
  assert.equal(fs.realpathSync(path.join(second.server, 'uksf_telemetry')), fs.realpathSync(path.join(base, 'run-b', 'uksf_telemetry')));
});

test('mission cleanup removes only the missions this run created', (t) => {
  const missions = fs.mkdtempSync(path.join(os.tmpdir(), 'missions-test-'));
  t.after(() => fs.rmSync(missions, { recursive: true, force: true }));
  const mine = path.join(missions, 'LifecycleTest-mine.VR.pbo');
  const other = path.join(missions, 'LifecycleTest-other.VR.pbo');
  fs.writeFileSync(mine, 'mine');
  fs.writeFileSync(other, 'other');
  clearMissions([mine]);
  assert.deepEqual(fs.readdirSync(missions), ['LifecycleTest-other.VR.pbo']);
});
