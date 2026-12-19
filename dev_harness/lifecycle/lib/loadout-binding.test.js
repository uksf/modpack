const test = require('node:test');
const assert = require('node:assert/strict');
const { kitFailures, strictReturnFailures, lifeIdFailures, changedLifeFailures } = require('./loadout-rows');

const copy = value => JSON.parse(JSON.stringify(value));
const weapon = (name, magazine) => [name, '', '', '', magazine ? [magazine, 12] : [], [], ''];
const raw = [
  weapon('arifle_MX_F', '30Rnd_65x39_caseless_mag'),
  [],
  weapon('hgun_P07_F', '16Rnd_9x21_Mag'),
  ['U_B_CombatUniform_mcam', [['30Rnd_65x39_caseless_mag', 3]]],
  ['V_PlateCarrier1_rgr', []],
  [],
  'H_HelmetB',
  '',
  [],
  ['ItemMap', 'ItemGPS', 'ItemRadio', 'ItemCompass', 'ItemWatch', ''],
];
const snapshot = {
  kind: 47,
  fields: ['2:1', 'arifle_MX_F||||30Rnd_65x39_caseless_mag', '', 'hgun_P07_F||||16Rnd_9x21_Mag', 'U_B_CombatUniform_mcam;30Rnd_65x39_caseless_mag*3', 'V_PlateCarrier1_rgr', '', 'H_HelmetB', '', '', 'ItemMap|ItemGPS|ItemRadio|ItemCompass|ItemWatch|'],
};
const off = { kind: 42, fields: ['loadouts', '0'] };
const on = { kind: 42, fields: ['loadouts', '1'] };

function withSlots(slots, id = '2:1') {
  const fields = snapshot.fields.slice();
  fields[0] = id;
  for (const [index, value] of Object.entries(slots)) fields[Number(index) + 1] = value;
  return { kind: 47, fields };
}

const aceKit = { 3: 'U_B_CombatUniform_mcam;ACE_fieldDressing*1,30Rnd_65x39_caseless_mag*3' };
const aceRaw = copy(raw);
aceRaw[3] = ['U_B_CombatUniform_mcam', [['ACE_fieldDressing', 1], ['30Rnd_65x39_caseless_mag', 3, 30]]];
const acreWrong = { 9: 'ItemMap|ItemGPS|ACRE_PRC343|ItemCompass|ItemWatch|' };
const aceCountWrong = { 3: 'U_B_CombatUniform_mcam;ACE_fieldDressing*2,30Rnd_65x39_caseless_mag*1' };

test('a first-kit observation from another unit fails', () => {
  const failures = kitFailures([withSlots({}, '2:1')], '2:1', { name: 'spawn-first', id: '2:9', loadout: raw }, []);
  assert.match(failures.join('; '), /2:1 spawn-first: unit 2:9 != 2:1/);
});

test('a matching respawn first kit from another unit fails', () => {
  const failures = kitFailures([withSlots({}, '2:5')], '2:5', { name: 'respawn-first', id: '2:1', loadout: raw }, []);
  assert.match(failures.join('; '), /2:5 respawn-first: unit 2:1 != 2:5/);
});

test('a reused second-respawn id fails', () => {
  const failures = lifeIdFailures([
    { name: 'spawn', id: '2:1', firstId: '2:1' },
    { name: 'respawn', id: '2:5', firstId: '2:5' },
    { name: 'respawn-same', id: '2:5', firstId: '2:5' },
  ]);
  assert.deepEqual(failures, ['respawn-same: unit 2:5 reuses an earlier life']);
});

test('a respawn timeout with no new observation fails', () => {
  const failures = [
    ...lifeIdFailures([{ name: 'respawn', id: '', firstId: '' }]),
    ...kitFailures([withSlots({}, '2:1')], '2:5', { name: 'respawn-first', id: '2:5', loadout: raw }, []),
  ];
  assert.match(failures.join('; '), /respawn: no unit id/);
  assert.match(failures.join('; '), /2:5 respawn-first: no kind 47/);
});

test('one historical row for three returns fails when later switch pairs are missing', () => {
  const rows = [off, on, snapshot];
  const steps = ['back-on', 'still-on', 'revert-on'].map(name => ({ name, at: rows.length, loadout: raw }));
  const failures = strictReturnFailures(rows, '2:1', steps);
  assert.equal(failures.filter(line => line.startsWith('2:1 back-on')).length, 0, failures.join('; '));
  assert.match(failures.join('; '), /2:1 still-on: no loadouts off\/on pair/);
  assert.match(failures.join('; '), /2:1 revert-on: no loadouts off\/on pair/);
});

test('each return keeps its own loadouts pair', () => {
  const row = snapshot;
  const rows = [off, on, row, off, on, row, off, on, row];
  const steps = [
    { name: 'back-on', at: 3, loadout: raw },
    { name: 'still-on', at: 6, loadout: raw },
    { name: 'revert-on', at: 9, loadout: raw },
  ];
  assert.deepEqual(strictReturnFailures(rows, '2:1', steps), []);
});

test('two identical respawn rows separated only by an fps switch fail', () => {
  const row = withSlots({}, '2:5');
  const failures = kitFailures([row, { kind: 42, fields: ['fps', '0'] }, row], '2:5', { name: 'respawn-first', id: '2:5', loadout: raw }, []);
  assert.deepEqual(failures, ['2:5 respawn-first: duplicate first kind 47']);
});

test('a verified loadouts return excuses a duplicate first row', () => {
  const row = withSlots({}, '2:5');
  assert.deepEqual(kitFailures([row, off, on, row], '2:5', { name: 'respawn-first', id: '2:5', loadout: raw }, []), []);
});

function wrongThenRight(id, name, slots, pattern) {
  const rows = [withSlots(slots, id), withSlots({}, id)];
  const failures = kitFailures(rows, id, { name: `${name}-first`, id, loadout: raw }, [{ name, at: 2, loadout: raw }]);
  assert.equal(failures.length, 1, failures.join('; '));
  assert.match(failures[0], pattern);
}

test('a wrong ACE kit then the right kit at spawn fails on the first row', () => {
  wrongThenRight('2:1', 'spawn', aceKit, /ACE_fieldDressing/);
});

test('a wrong ACRE radio then the right radio at spawn fails on the first row', () => {
  wrongThenRight('2:1', 'spawn', acreWrong, /ACRE_PRC343/);
});

test('a wrong ACE kit and cargo count then the right kit at spawn fails on the first row', () => {
  wrongThenRight('2:1', 'spawn', aceCountWrong, /ACE_fieldDressing",2.*30Rnd_65x39_caseless_mag",1/);
});

test('a wrong ACE kit then the right kit at respawn fails on the first row', () => {
  wrongThenRight('2:5', 'respawn', aceKit, /ACE_fieldDressing/);
});

test('a changed respawn kit matches the new observation and differs from the previous life', () => {
  const row = withSlots(aceKit, '2:5');
  assert.deepEqual(changedLifeFailures([row], '2:5', { loadout: aceRaw }, { loadout: raw }), []);
  const same = changedLifeFailures([withSlots({}, '2:5')], '2:5', { loadout: raw }, { loadout: raw });
  assert.match(same.join('; '), /matches the previous life's last kit/);
});
