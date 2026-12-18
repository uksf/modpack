const test = require('node:test');
const assert = require('node:assert/strict');
const { stripLoadout, applyLoadout, armed, matchSteps, offWindowFailures, aiFailures, wireLine, emptyLoadout } = require('./loadout-rows');

const raw = [
  ['arifle_MX_F', '', '', 'optic_Aco', ['30Rnd_65x39_caseless_mag', 30], [], ''],
  [],
  ['hgun_P07_F', '', '', '', ['16Rnd_9x21_Mag', 16], [], ''],
  ['U_B_CombatUniform_mcam', [['FirstAidKit', 1], ['30Rnd_65x39_caseless_mag', 2, 30], ['30Rnd_65x39_caseless_mag', 1, 10]]],
  [],
  [],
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
    '',
    'H_HelmetB',
    '',
    '',
    'ItemMap||ItemRadio|ItemCompass|ItemWatch|',
  ],
};

test('strip drops magazine ammo and merges container classes', () => {
  assert.deepEqual(stripLoadout(raw)[3], ['U_B_CombatUniform_mcam', [['FirstAidKit', 1], ['30Rnd_65x39_caseless_mag', 3]]]);
  assert.deepEqual(stripLoadout(raw)[0][4], '30Rnd_65x39_caseless_mag');
  assert.equal(stripLoadout(raw)[0].length, 7);
});

test('kind 47 rebuilds the stripped loadout and shows which weapons are carried', () => {
  const loadout = applyLoadout(emptyLoadout(), snapshot);
  assert.deepEqual(loadout, stripLoadout(raw));
  assert.deepEqual(armed(loadout), { primary: true, launcher: false, handgun: true });
});

test('kind 48 keeps only the changed slot and a cleared weapon is not carried', () => {
  const hatted = JSON.parse(JSON.stringify(raw));
  hatted[6] = 'H_Cap_red';
  const launched = JSON.parse(JSON.stringify(hatted));
  launched[1] = ['launch_NLAW_F', '', '', '', ['NLAW_F', 1], [], ''];
  const cleared = JSON.parse(JSON.stringify(launched));
  cleared[0] = [];
  const rows = [
    snapshot,
    { kind: 48, fields: ['2:1', '6', 'H_Cap_red'] },
    { kind: 48, fields: ['2:1', '1', 'launch_NLAW_F||||NLAW_F'] },
    { kind: 48, fields: ['2:1', '0', ''] },
  ];
  const steps = [
    { name: 'spawn', id: '2:1', loadout: raw },
    { name: 'headgear', id: '2:1', loadout: hatted },
    { name: 'weapon', id: '2:1', loadout: launched },
    { name: 'clear', id: '2:1', loadout: cleared },
  ];
  const matched = matchSteps(rows, steps);
  assert.deepEqual(matched.failures, []);
  assert.deepEqual(armed(matched.state), { primary: false, launcher: true, handgun: true });
});

test('a delta that repeats an unchanged slot is named', () => {
  const hatted = JSON.parse(JSON.stringify(raw));
  hatted[6] = 'H_Cap_red';
  const matched = matchSteps([
    snapshot,
    { kind: 48, fields: ['2:1', '6', 'H_Cap_red', '7', ''] },
  ], [
    { name: 'spawn', id: '2:1', loadout: raw },
    { name: 'headgear', id: '2:1', loadout: hatted },
  ]);
  assert.equal(matched.failures.length, 1);
  assert.match(matched.failures[0], /headgear: kind 48 has unchanged slots 7/);
});

test('loadouts switched off must not contain a kind 48', () => {
  const rows = [
    { kind: 42, fields: ['loadouts', '0'] },
    { kind: 48, fields: ['2:1', '7', 'G_Bandanna_blk'] },
    { kind: 42, fields: ['loadouts', '1'] },
  ];
  const failures = offWindowFailures([{ producerId: '4', rawRows: rows }]);
  assert.deepEqual(failures, ['4: kind 48 for 2:1 while loadouts off']);
});

test('an AI unit has one snapshot after the area returns and no delta', () => {
  const rows = [
    { kind: 42, fields: ['loadouts', '0'] },
    { kind: 42, fields: ['loadouts', '1'] },
    { kind: 47, fields: ['3:4', 'arifle_Katiba_F', '', '', '', '', '', '', '', '', ''] },
    { kind: 48, fields: ['3:4', '2', 'hgun_P07_F'] },
  ];
  const failures = aiFailures(rows, '3:4', 2);
  assert.equal(failures[0], '3:4: 1 kind 48 rows, first 3:4|2|hgun_P07_F');
  const clean = aiFailures(rows.filter(row => row.kind !== 48), '3:4', 2);
  assert.deepEqual(clean, []);
});

test('a row line length counts the trailing newline', () => {
  const wire = wireLine(47, ['2:1', '']);
  assert.equal(wire.line, 'R\t47\t2:1\t');
  assert.equal(wire.bytes, 10);
});
