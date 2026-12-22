const test = require('node:test');
const assert = require('node:assert/strict');
const { captureSpec } = require('./spec-proof');
const { captureLoadout } = require('./loadout-proof');
const { captureHandoff } = require('./handoff-proof');
const { captureObjects } = require('./objects-proof');
const { scriptedEnd } = require('./vr-proof');
const { medical } = require('./altis-proof');
const { statsProof, uavStats } = require('../statistics/stats-proof');

const failing = pairs => pairs.filter(([, actual, expected]) => actual !== expected);
const named = (pairs, name) => (pairs.find(([item]) => item === name) || [])[1];

test('capture-spec without its watch lines fails each named watch check', () => {
  const pairs = captureSpec({ text: '', hcText: '', playerText: '', read: () => [], missionName: '' });
  assert.equal(named(pairs, 'sampled man is watched but not pending'), 'active watch state missing');
  assert.equal(named(pairs, 'deleted man leaves both watch tables'), 'deleted watch state missing');
});

test('capture-loadout without a done line fails the completion and checkpoint checks', () => {
  const pairs = captureLoadout('[LCLOADOUT] fail respawn timeout', () => []);
  assert.equal(named(pairs, 'loadout mission finished'), '[LCLOADOUT] fail respawn timeout');
  assert.equal(named(pairs, 'every player checkpoint was logged on one unit before respawn'), 'none spawn undefined other units none');
});

test('scripted end without its ending line names the missing scripted end and mission end', () => {
  assert.deepEqual(scriptedEnd('', []), [
    ['the mission script ends the mission', 'no scripted end', 'ok'],
    ['mission ended', 'no MPEnded line', 'ok'],
  ]);
});

test('handoff, objects and medical proofs fail every check when their evidence is missing', () => {
  for (const pairs of [captureHandoff('', []), captureObjects('', []), medical('', [])]) {
    assert.ok(pairs.length > 0);
    assert.deepEqual(failing(pairs), pairs);
  }
  assert.deepEqual(medical('', []).map(([, actual]) => actual), ['no done line', 'no run line', 'no producer 1 segments', 'no producer missing']);
});

test('handoff counts Local-handler suppression logged before the ready line', () => {
  const text = [
    '[LCHANDOFF] capture-local-suppressed 4:7 true',
    '[LCHANDOFF] capture-local-suppressed 4:11 true',
    '[LCHANDOFF] ready 4:7 4:11 2:208 4 4',
    '[LCHANDOFF] serial-before -1 -1',
    '[LCHANDOFF] events [2026,12,21,1,1] 1',
    '[LCHANDOFF] finish false 0',
  ].join('\n');
  assert.equal(named(captureHandoff(text, []), 'both capture Local handlers are suppressed before takeover'), 'ok');
});

test('statistics proofs name the missing completion and the missing player', () => {
  assert.deepEqual(statsProof('', null, '7656'), [['statistics script completed', 'fired  medical  owners ', 'ok']]);
  assert.deepEqual(uavStats({ players: { other: { totalShots: 2 } } }, '7656').map(([, actual]) => actual), ['other', null]);
  assert.deepEqual(uavStats({ players: { 7656: { totalShots: 1 } } }, '7656').map(([, actual, expected]) => [actual, expected]), [['ok', 'ok'], [1, 2]]);
});
