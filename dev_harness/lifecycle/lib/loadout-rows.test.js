const test = require('node:test');
const assert = require('node:assert/strict');
const { stripLoadout, decodeSnapshot, armed, replay, snapshotAfter, deathOrder, expectProducers, offWindowFailures, afterDeletion, classRowFailures } = require('./loadout-rows');

const copy = value => JSON.parse(JSON.stringify(value));
const pistol = ['hgun_P07_F', '', '', '', ['16Rnd_9x21_Mag', 17], [], ''];
const silenced = ['hgun_P07_F', 'muzzle_snds_L', '', '', ['16Rnd_9x21_Mag', 12], [], ''];

const raw = [
  ['arifle_MX_F', '', '', 'optic_Aco', ['30Rnd_65x39_caseless_mag', 30], [], ''],
  [],
  pistol,
  ['U_B_CombatUniform_mcam', [['FirstAidKit', 1], ['30Rnd_65x39_caseless_mag', 2, 30], ['30Rnd_65x39_caseless_mag', 1, 10]]],
  [],
  ['B_AssaultPack_mcamo', [[silenced, 1]]],
  'H_HelmetB',
  '',
  [],
  ['ItemMap', '', 'ItemRadio', 'ItemCompass', 'ItemWatch', ''],
];

const snapshot = {
  kind: 47,
  fields: [
    '2:1',
    'arifle_MX_F|||optic_Aco|30Rnd_65x39_caseless_mag',
    '',
    'hgun_P07_F||||16Rnd_9x21_Mag',
    'U_B_CombatUniform_mcam;FirstAidKit*1,30Rnd_65x39_caseless_mag*3',
    '',
    'B_AssaultPack_mcamo;hgun_P07_F|muzzle_snds_L|||16Rnd_9x21_Mag*1',
    'H_HelmetB',
    '',
    '',
    'ItemMap||ItemRadio|ItemCompass|ItemWatch|',
  ],
};

const silencedStripped = ['hgun_P07_F', 'muzzle_snds_L', '', '', '16Rnd_9x21_Mag', '', ''];
const pistolStripped = ['hgun_P07_F', '', '', '', '16Rnd_9x21_Mag', '', ''];

test('strip drops magazine ammo, merges container entries and keeps a weapon inside a container', () => {
  const stripped = stripLoadout(raw);
  assert.deepEqual(stripped[3], ['U_B_CombatUniform_mcam', [['FirstAidKit', 1], ['30Rnd_65x39_caseless_mag', 3]]]);
  assert.deepEqual(stripped[5], ['B_AssaultPack_mcamo', [[silencedStripped, 1]]]);
  assert.equal(stripped[0][4], '30Rnd_65x39_caseless_mag');
});

test('kind 47 rebuilds the stripped loadout and shows which weapons are carried', () => {
  const loadout = decodeSnapshot(snapshot);
  assert.deepEqual(loadout, stripLoadout(raw));
  assert.deepEqual(armed(loadout), { primary: true, launcher: false, handgun: true });
});

function withSlots(slots) {
  const row = copy(snapshot);
  for (const [slot, text] of Object.entries(slots)) row.fields[Number(slot) + 1] = text;
  return row;
}

test('a pistol moved from the handgun slot into the backpack and then removed round-trips exactly', () => {
  const holstered = copy(raw);
  holstered[2] = [];
  holstered[5] = ['B_AssaultPack_mcamo', [[silenced, 1], [pistol, 1]]];
  const unpacked = copy(holstered);
  unpacked[5] = ['B_AssaultPack_mcamo', []];
  const holster = withSlots({ 2: '', 5: 'B_AssaultPack_mcamo;hgun_P07_F|muzzle_snds_L|||16Rnd_9x21_Mag*1,hgun_P07_F||||16Rnd_9x21_Mag*1' });
  const unpack = withSlots({ 2: '', 5: 'B_AssaultPack_mcamo' });
  assert.deepEqual(decodeSnapshot(holster)[5], ['B_AssaultPack_mcamo', [[silencedStripped, 1], [pistolStripped, 1]]]);
  const result = replay([snapshot, holster, unpack], '2:1', [
    { name: 'spawn', fresh: true, loadout: raw, at: 1 },
    { name: 'holster', fresh: true, loadout: holstered, at: 2 },
    { name: 'unpack', fresh: true, loadout: unpacked, at: 3 },
  ]);
  assert.deepEqual(result.failures, []);
});

test('a bare weapon inside a container keeps its separator and decodes as a weapon', () => {
  const row = withSlots({ 5: 'B_AssaultPack_mcamo;hgun_P07_F|*1,FirstAidKit*2' });
  assert.deepEqual(decodeSnapshot(row)[5], ['B_AssaultPack_mcamo', [[['hgun_P07_F', '', '', '', '', '', ''], 1], ['FirstAidKit', 2]]]);
});

const hatted = copy(raw);
hatted[6] = 'H_Cap_red';
const steps = [
  { name: 'spawn', fresh: true, loadout: raw, at: 1 },
  { name: 'headgear', fresh: true, loadout: hatted, at: 2 },
  { name: 'headgear-back', fresh: true, loadout: raw, at: 3 },
];

test('each checkpoint needs its own kind 47 that rebuilds the logged loadout', () => {
  const rows = [snapshot, withSlots({ 6: 'H_Cap_red' }), snapshot];
  assert.deepEqual(replay(rows, '2:1', steps).failures, []);
  const missing = replay(rows.slice(0, 2), '2:1', steps).failures;
  assert.equal(missing[0], '2:1 headgear-back: no kind 47 since the last checkpoint');
  assert.match(missing[1], /^2:1 headgear-back: rebuilt .*H_Cap_red.* != getUnitLoadout minus ammo .*H_HelmetB/);
  assert.equal(missing.length, 2);
});

test('a wrong spawn snapshot is named at the checkpoint and the tail after the last checkpoint is named', () => {
  const wrong = withSlots({ 6: 'H_Beret_blk' });
  const rows = [wrong, withSlots({ 6: 'H_Cap_red' }), snapshot, snapshot];
  const failures = replay(rows, '2:1', steps).failures;
  assert.equal(failures.length, 2, failures.join('; '));
  assert.match(failures[0], /^2:1 spawn: rebuilt .*H_Beret_blk/);
  assert.equal(failures[1], `2:1: unexpected tail kind 47 ${snapshot.fields.join('|')}`);
});

const aceUniform = 'U_B_CombatUniform_mcam;ACE_fieldDressing*1,ACE_packingBandage*1,ACE_morphine*1,ACE_tourniquet*1,30Rnd_65x39_caseless_mag*3';
const acreRadio = 'ItemMap||ItemRadioAcreFlagged|ItemCompass|ItemWatch|';

test('a wrong uniform, a missing radio and a missing compass each fail on their own', () => {
  const logged = copy(raw);
  logged[3] = ['U_B_CombatUniform_mcam', [['ACE_fieldDressing', 1], ['ACE_packingBandage', 1], ['ACE_morphine', 1], ['ACE_tourniquet', 1], ['30Rnd_65x39_caseless_mag', 3]]];
  logged[9] = ['ItemMap', '', 'ItemRadioAcreFlagged', 'ItemCompass', 'ItemWatch', ''];
  const spawn = (uniform, linked) => replay([withSlots({ 3: uniform, 9: linked })], '2:1', [{ name: 'spawn', fresh: true, loadout: logged, at: 1 }]);
  assert.deepEqual(spawn(aceUniform, acreRadio).failures, []);
  const wrongUniform = spawn(aceUniform.replace('mcam;', 'mcam_tshirt;'), acreRadio);
  assert.equal(wrongUniform.failures.length, 1, wrongUniform.failures.join('; '));
  assert.match(wrongUniform.failures[0], /U_B_CombatUniform_mcam_tshirt/);
  const missingRadio = spawn(aceUniform, 'ItemMap|||ItemCompass|ItemWatch|');
  assert.equal(missingRadio.failures.length, 1, missingRadio.failures.join('; '));
  assert.match(missingRadio.failures[0], /ItemRadioAcreFlagged/);
  const missingCompass = spawn(aceUniform, 'ItemMap||ItemRadioAcreFlagged||ItemWatch|');
  assert.equal(missingCompass.failures.length, 1, missingCompass.failures.join('; '));
  assert.match(missingCompass.failures[0], /ItemCompass/);
});

test('a return snapshot before the on marker fails, and one after it does not', () => {
  const on = row => row.kind === 42 && row.fields[0] === 'loadouts' && String(row.fields[1]) === '1';
  const early = [{ kind: 47, fields: snapshot.fields }, { kind: 42, fields: ['loadouts', '1'] }];
  assert.deepEqual(snapshotAfter(early, '2:1', on, 'on'), ['2:1 on: no kind 47 after marker']);
  const late = [{ kind: 42, fields: ['loadouts', '0'] }, { kind: 42, fields: ['loadouts', '1'] }, { kind: 47, fields: snapshot.fields }];
  assert.deepEqual(snapshotAfter(late, '2:1', on, 'on'), []);
});

test('an owner-return snapshot before the claim fails', () => {
  const claim = row => row.kind === 12 && row.fields[0] === '2:1';
  const early = [{ kind: 47, fields: snapshot.fields }, { kind: 12, fields: ['2:1'] }];
  assert.deepEqual(snapshotAfter(early, '2:1', claim, 'claim'), ['2:1 claim: no kind 47 after marker']);
  const late = [{ kind: 12, fields: ['2:1'] }, { kind: 47, fields: snapshot.fields }];
  assert.deepEqual(snapshotAfter(late, '2:1', claim, 'claim'), []);
});

test('a kind 47 must precede death and nothing follows it', () => {
  const good = [{ kind: 47, fields: snapshot.fields }, { kind: 4, fields: ['2:1'] }];
  assert.deepEqual(deathOrder(good, '2:1'), []);
  assert.deepEqual(deathOrder([{ kind: 4, fields: ['2:1'] }, { kind: 47, fields: snapshot.fields }], '2:1'), ['2:1: kind 47 follows death', '2:1: kind 47 after death ' + snapshot.fields.join('|')]);
});

test('rows on the wrong producer or a missing producer are named', () => {
  const producers = [{ producerId: '1', rawRows: [snapshot] }, { producerId: '4', rawRows: [] }];
  assert.deepEqual(expectProducers(producers, '2:1', ['4']), ['2:1: rows on producers ["1"], expected ["4"]']);
  assert.deepEqual(expectProducers(producers, '2:1', ['1']), []);
  assert.deepEqual(offWindowFailures([producers[1]], ['1', '4']), ['producer 1 missing from the reader', '4: expected loadouts off then on, got []']);
});

test('an empty off-window reader fails', () => {
  assert.deepEqual(offWindowFailures([], ['1']), ['producer 1 missing from the reader', 'no producers read']);
});

test('loadouts switched off must not contain a kind 47', () => {
  const rows = [
    { kind: 42, fields: ['loadouts', '0'] },
    { kind: 47, fields: snapshot.fields },
    { kind: 42, fields: ['loadouts', '1'] },
  ];
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: rows }], ['4']), ['4: kind 47 for 2:1 while loadouts off']);
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: [rows[0], rows[2], rows[1]] }], ['4']), []);
});

test('a row after deletion is named and a deletion row is required', () => {
  const rows = [snapshot, { kind: 29, fields: ['2:1'] }, { kind: 47, fields: snapshot.fields }];
  assert.deepEqual(afterDeletion(rows, '2:1'), [`2:1: kind 47 after deletion ${snapshot.fields.join('|')}`]);
  assert.deepEqual(afterDeletion(rows.slice(0, 2), '2:1'), []);
  assert.deepEqual(afterDeletion([snapshot], '2:1'), ['2:1: no kind 29 deletion row']);
});

test('facewear needs one class definition rooted in CfgGlasses', () => {
  const good = [{ kind: 25, fields: ['G_Bandanna_blk', 'CfgGlasses', 'Bandana (Black)', '', ''] }];
  assert.deepEqual(classRowFailures(good, 'G_Bandanna_blk', 'CfgGlasses'), []);
  assert.deepEqual(classRowFailures([], 'G_Bandanna_blk', 'CfgGlasses'), ['G_Bandanna_blk: expected 1 kind 25, got 0']);
  assert.deepEqual(classRowFailures([{ kind: 25, fields: ['G_Bandanna_blk', 'CfgWeapons', 'x'] }], 'G_Bandanna_blk', 'CfgGlasses'), ['G_Bandanna_blk: kind 25 G_Bandanna_blk|CfgWeapons|x, expected root CfgGlasses and a display name']);
});
