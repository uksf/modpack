const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { matchesProfiles } = require('./session');

test('process ownership requires an exact profiles argument', () => {
  const profile = path.resolve('owned profiles', 'server');
  const profiles = [profile.toLowerCase()];
  const process = commandLine => ({ name: 'arma3server_x64.exe', commandLine });
  assert.equal(matchesProfiles(process(`-profiles="${profile}" -client`), profiles), true);
  assert.equal(matchesProfiles(process(`-profiles="${profile}-foreign" -client`), profiles), false);
  assert.equal(matchesProfiles(process(`-other="${profile}"`), profiles), false);
  assert.equal(matchesProfiles({ name: 'other.exe', commandLine: `-profiles="${profile}"` }, profiles), false);
});
