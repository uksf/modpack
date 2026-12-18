const test = require('node:test');
const assert = require('node:assert/strict');
const { stripLoadout, applyLoadout, armed, replay, snapshotAfter, deathOrder, keyframeDue, KEYFRAME_SECONDS, expectProducers, offWindowFailures, afterDeletion, classRowFailures, wireLine, emptyLoadout } = require('./loadout-rows');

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
  const loadout = applyLoadout(emptyLoadout(), snapshot);
  assert.deepEqual(loadout, stripLoadout(raw));
  assert.deepEqual(armed(loadout), { primary: true, launcher: false, handgun: true });
});

test('a pistol moved from the handgun slot into the backpack and then removed round-trips exactly', () => {
  const holstered = copy(raw);
  holstered[2] = [];
  holstered[5] = ['B_AssaultPack_mcamo', [[silenced, 1], [pistol, 1]]];
  const unpacked = copy(holstered);
  unpacked[5] = ['B_AssaultPack_mcamo', []];
  const holster = { kind: 48, fields: ['2:1', '2', '', '5', 'B_AssaultPack_mcamo;hgun_P07_F|muzzle_snds_L|||16Rnd_9x21_Mag*1,hgun_P07_F||||16Rnd_9x21_Mag*1'] };
  const unpack = { kind: 48, fields: ['2:1', '5', 'B_AssaultPack_mcamo'] };
  const afterHolster = applyLoadout(applyLoadout(emptyLoadout(), snapshot), holster);
  assert.deepEqual(afterHolster[2], []);
  assert.deepEqual(afterHolster[5], ['B_AssaultPack_mcamo', [[silencedStripped, 1], [pistolStripped, 1]]]);
  assert.deepEqual(applyLoadout(afterHolster, unpack)[5], ['B_AssaultPack_mcamo', []]);
  const result = replay([snapshot, holster, unpack], '2:1', [
    { name: 'spawn', kind: 47, loadout: raw, at: 1 },
    { name: 'holster', kind: 48, loadout: holstered, at: 2 },
    { name: 'unpack', kind: 48, loadout: unpacked, at: 3 },
  ]);
  assert.deepEqual(result.failures, []);
});

test('a bare weapon inside a container keeps its separator and decodes as a weapon', () => {
  const row = { kind: 48, fields: ['2:1', '5', 'B_AssaultPack_mcamo;hgun_P07_F|*1,FirstAidKit*2'] };
  assert.deepEqual(applyLoadout(emptyLoadout(), row)[5], ['B_AssaultPack_mcamo', [[['hgun_P07_F', '', '', '', '', '', ''], 1], ['FirstAidKit', 2]]]);
});

const hatted = copy(raw);
hatted[6] = 'H_Cap_red';
const steps = [
  { name: 'spawn', kind: 47, loadout: raw, at: 1 },
  { name: 'headgear', kind: 48, loadout: hatted, at: 2 },
  { name: 'headgear-back', kind: 48, loadout: raw, at: 3 },
];

test('two successive changes to one slot each write a delta from the last written state', () => {
  const rows = [snapshot, { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] }, { kind: 48, fields: ['2:1', '6', 'H_HelmetB'] }];
  assert.deepEqual(replay(rows, '2:1', steps).failures, []);
  const missing = replay(rows.slice(0, 2), '2:1', steps).failures;
  assert.equal(missing[0], '2:1 headgear-back: no row, expected kind 48');
  assert.match(missing[1], /^2:1 headgear-back: rebuilt /);
});

test('a wrong spawn snapshot is named at the checkpoint and is not repaired by a later row', () => {
  const wrong = copy(snapshot);
  wrong.fields[7] = 'H_Beret_blk';
  const rows = [wrong, { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] }, { kind: 48, fields: ['2:1', '6', 'H_HelmetB'] }];
  const failures = replay(rows, '2:1', steps).failures;
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^2:1 spawn: rebuilt /);
});

const aceUniform = 'U_B_CombatUniform_mcam;ACE_fieldDressing*1,ACE_packingBandage*1,ACE_morphine*1,ACE_tourniquet*1,30Rnd_65x39_caseless_mag*3';
const acreRadio = 'ItemMap||ItemRadioAcreFlagged|ItemCompass|ItemWatch|';

function spawnRows(uniform, linked) {
  const row = copy(snapshot);
  row.fields[4] = uniform;
  row.fields[10] = linked;
  return [row];
}

test('a wrong uniform, a missing radio, a missing compass and a duplicate uniform delta each fail on their own', () => {
  const logged = copy(raw);
  logged[3] = ['U_B_CombatUniform_mcam', [['ACE_fieldDressing', 1], ['ACE_packingBandage', 1], ['ACE_morphine', 1], ['ACE_tourniquet', 1], ['30Rnd_65x39_caseless_mag', 3]]];
  logged[9] = ['ItemMap', '', 'ItemRadioAcreFlagged', 'ItemCompass', 'ItemWatch', ''];
  const spawn = rows => replay(rows, '2:1', [{ name: 'spawn', kind: 47, loadout: logged, at: rows.length }]);
  const wrongUniform = spawn(spawnRows('U_B_CombatUniform_mcam_tshirt;ACE_fieldDressing*1,ACE_packingBandage*1,ACE_morphine*1,ACE_tourniquet*1,30Rnd_65x39_caseless_mag*3', acreRadio));
  assert.equal(wrongUniform.failures.length, 1, wrongUniform.failures.join('; '));
  assert.match(wrongUniform.failures[0], /U_B_CombatUniform_mcam_tshirt/);
  const missingRadio = spawn(spawnRows(aceUniform, 'ItemMap|||ItemCompass|ItemWatch|'));
  assert.equal(missingRadio.failures.length, 1, missingRadio.failures.join('; '));
  assert.match(missingRadio.failures[0], /ItemRadioAcreFlagged/);
  const missingCompass = spawn(spawnRows(aceUniform, 'ItemMap||ItemRadioAcreFlagged||ItemWatch|'));
  assert.equal(missingCompass.failures.length, 1, missingCompass.failures.join('; '));
  assert.match(missingCompass.failures[0], /ItemCompass/);
  const duplicate = [
    snapshot,
    { kind: 48, fields: ['2:1', '3', aceUniform, '9', acreRadio] },
    { kind: 48, fields: ['2:1', '3', aceUniform] },
  ];
  const repeated = replay(duplicate, '2:1', [{ name: 'spawn', kind: 47, loadout: logged, at: 3 }]);
  assert.equal(repeated.failures.length, 1, repeated.failures.join('; '));
  assert.equal(repeated.failures[0], `2:1 spawn: delta changes nothing 2:1|3|${aceUniform}`);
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

test('a keyframe is due on the first visit at 600 seconds and not before', () => {
  assert.equal(KEYFRAME_SECONDS, 600);
  assert.equal(keyframeDue(599, 0), false);
  assert.equal(keyframeDue(600, 0), true);
  assert.equal(keyframeDue(1000, 400), true);
  assert.equal(keyframeDue(999, 400), false);
});

test('a kind 47 must precede death and nothing follows it', () => {
  const good = [{ kind: 47, fields: snapshot.fields }, { kind: 4, fields: ['2:1'] }];
  assert.deepEqual(deathOrder(good, '2:1'), []);
  assert.deepEqual(deathOrder([{ kind: 4, fields: ['2:1'] }, { kind: 47, fields: snapshot.fields }], '2:1'), ['2:1: kind 47 follows death', '2:1: kind 47 after death ' + snapshot.fields.join('|')]);
});

test('a duplicate delta and an unexpected tail row are named', () => {
  const duplicate = [snapshot, { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] }, { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] }, { kind: 48, fields: ['2:1', '6', 'H_HelmetB'] }];
  const failures = replay(duplicate, '2:1', steps).failures;
  assert.equal(failures[0], '2:1 headgear-back: delta changes nothing 2:1|6|H_Cap_red');
  assert.match(failures[1], /^2:1 headgear-back: rebuilt /);
  assert.equal(failures[2], '2:1: unexpected tail row kind 48 2:1|6|H_HelmetB');
  const tail = [snapshot, { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] }, { kind: 48, fields: ['2:1', '6', 'H_HelmetB'] }, { kind: 47, fields: snapshot.fields }];
  assert.deepEqual(replay(tail, '2:1', steps).failures, [`2:1: unexpected tail row kind 47 ${snapshot.fields.join('|')}`]);
});

test('a snapshot where a delta is expected is named', () => {
  const rows = [snapshot, { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] }, { kind: 47, fields: snapshot.fields }];
  assert.deepEqual(replay(rows, '2:1', steps).failures, [`2:1 headgear-back: expected kind 48, got kind 47 ${snapshot.fields.join('|')}`]);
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

test('loadouts switched off must not contain a kind 48', () => {
  const rows = [
    { kind: 42, fields: ['loadouts', '0'] },
    { kind: 48, fields: ['2:1', '7', 'G_Bandanna_blk'] },
    { kind: 42, fields: ['loadouts', '1'] },
  ];
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: rows }], ['4']), ['4: kind 48 for 2:1 while loadouts off']);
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

test('a row line length counts the trailing newline', () => {
  const wire = wireLine(47, ['2:1', '']);
  assert.equal(wire.line, 'R\t47\t2:1\t');
  assert.equal(wire.bytes, 10);
});
