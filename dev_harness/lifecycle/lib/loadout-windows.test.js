const test = require('node:test');
const assert = require('node:assert/strict');
const { stripLoadout, decodeSnapshot, windowFailures, offWindowFailures, areaReturnFailures, claimWindowFailures, boundSteps, loadoutEventName } = require('./loadout-rows');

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

function withSlots(slots, id = '2:1') {
  const fields = snapshot.fields.slice();
  fields[0] = id;
  for (const [index, value] of Object.entries(slots)) fields[Number(index) + 1] = value;
  return { kind: 47, fields };
}

const off = { kind: 42, fields: ['loadouts', '0'] };
const on = { kind: 42, fields: ['loadouts', '1'] };

test('two correct snapshots at one trigger fail the exact count', () => {
  const failures = windowFailures([snapshot, snapshot], '2:1', [{ name: 'spawn', from: 0, to: 2, count: 1, loadout: raw }]);
  assert.deepEqual(failures, ['2:1 spawn: expected 1 kind 47, got 2']);
});

test('a wrong snapshot then a correct one fails the exact count and names the wrong kit', () => {
  const wrong = withSlots({ 6: 'H_Beret_blk' });
  const failures = windowFailures([wrong, snapshot], '2:1', [{ name: 'spawn', from: 0, to: 2, count: 1, loadout: raw }]);
  assert.equal(failures[0], '2:1 spawn: expected 1 kind 47, got 2');
  assert.match(failures[1], /H_Beret_blk/);
  assert.equal(failures.length, 2);
});

test('a kind 48 row next to a correct kind 47 fails', () => {
  const failures = windowFailures([snapshot, { kind: 48, fields: ['2:1', 'delta'] }], '2:1', [{ name: 'spawn', from: 0, to: 1, count: 1, loadout: raw }]);
  assert.deepEqual(failures, ['2:1: kind 48 2:1|delta']);
});

test('two snapshots after a claim fail the exact count', () => {
  const rows = [{ kind: 12, fields: ['2:1'] }, snapshot, snapshot];
  const step = { name: 'claim', at: rows.length, loadout: raw };
  assert.deepEqual(claimWindowFailures(rows, '2:1', step), ['2:1 claim: expected 1 kind 47, got 2']);
  assert.deepEqual(claimWindowFailures([{ kind: 12, fields: ['2:1'] }, snapshot], '2:1', { name: 'claim', at: 2, loadout: raw }), []);
});

test('a snapshot after a second area-off marker fails, including an open-ended final off', () => {
  const open = [off, on, off, snapshot];
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: open }], ['4']), ['4: kind 47 for 2:1 while loadouts off']);
  const closed = [off, on, off, snapshot, on];
  assert.deepEqual(offWindowFailures([{ producerId: '1', rawRows: closed }], ['1']), ['1: kind 47 for 2:1 while loadouts off']);
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: [off, on, snapshot] }], ['4']), []);
});

function returned(id, kit) {
  const row = withSlots(kit, id);
  return [off, on, row];
}

test('an unchanged player kit writes nothing while off and one kind 47 of that kit after on', () => {
  const rows = returned('2:1', {});
  const step = { name: 'still-on', at: rows.length, loadout: raw };
  assert.deepEqual(areaReturnFailures(rows, '2:1', step), []);
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: rows }], ['4']), []);
  assert.deepEqual(areaReturnFailures([off, on], '2:1', { name: 'still-on', at: 2, loadout: raw }), ['2:1 still-on: expected 1 kind 47, got 0']);
});

test('a changed-then-reverted player kit writes the restored kit once after on and never the temporary kit', () => {
  const rows = returned('2:1', {});
  const step = { name: 'revert-on', at: rows.length, loadout: raw };
  assert.deepEqual(areaReturnFailures(rows, '2:1', step), []);
  assert.equal(rows.some(row => row.kind === 47 && row.fields.join('|').includes('H_Cap_red')), false);
  const leaked = [off, withSlots({ 6: 'H_Cap_red' }), on, snapshot];
  assert.deepEqual(offWindowFailures([{ producerId: '4', rawRows: leaked }], ['4']), ['4: kind 47 for 2:1 while loadouts off']);
  assert.match(areaReturnFailures([off, on, withSlots({ 6: 'H_Cap_red' })], '2:1', step).join(';'), /H_Cap_red/);
});

test('an unchanged AI kit writes nothing while off and one kind 47 of that kit after on', () => {
  const id = '2:9';
  const rows = returned(id, {});
  const logged = copy(raw);
  assert.deepEqual(decodeSnapshot(rows[2]), stripLoadout(logged));
  assert.deepEqual(areaReturnFailures(rows, id, { name: 'plain-on', at: rows.length, loadout: logged }), []);
  assert.deepEqual(offWindowFailures([{ producerId: '1', rawRows: rows }], ['1']), []);
});

test('a changed-then-reverted AI kit writes the restored kit once after on and never the temporary kit', () => {
  const id = '2:9';
  const rows = returned(id, {});
  const step = { name: 'flip-on', at: rows.length, loadout: raw };
  assert.deepEqual(areaReturnFailures(rows, id, step), []);
  assert.equal(rows.filter(row => row.kind === 47).length, 1);
  const leaked = [off, withSlots({ 6: 'H_Beret_blk' }, id), on, withSlots({}, id)];
  assert.deepEqual(offWindowFailures([{ producerId: '1', rawRows: leaked }], ['1']), [`1: kind 47 for ${id} while loadouts off`]);
});

test('an acre loadout event inside the spawn window fails, and the same event bounded outside it passes', () => {
  const acreLinked = 'ItemMap|ItemGPS|ItemRadioAcreFlagged|ItemCompass|ItemWatch|';
  const acre = withSlots({ 9: acreLinked });
  const acreRaw = copy(raw);
  acreRaw[9] = ['ItemMap', 'ItemGPS', 'ItemRadioAcreFlagged', 'ItemCompass', 'ItemWatch', ''];
  assert.equal(loadoutEventName(stripLoadout(raw), decodeSnapshot(acre)), 'acre-loadout');
  const inside = windowFailures([snapshot, acre], '2:1', [{ name: 'spawn', from: 0, to: 2, count: 1, loadout: raw }]);
  assert.equal(inside[0], '2:1 spawn: expected 1 kind 47, got 2');
  assert.match(inside[1], /ItemRadioAcreFlagged/);
  assert.deepEqual(boundSteps([snapshot, acre], '2:1', [{ name: 'spawn', at: 2, loadout: raw }]), []);
  const weaponRaw = copy(acreRaw);
  weaponRaw[1] = ['launch_NLAW_F', '', '', '', ['NLAW_F', 1], [], ''];
  const weapon = withSlots({ 1: 'launch_NLAW_F||||NLAW_F', 9: acreLinked });
  assert.deepEqual(boundSteps([snapshot, acre, weapon], '2:1', [
    { name: 'spawn', at: 1, loadout: raw },
    { name: 'weapon', at: 3, loadout: weaponRaw },
  ]), []);
  const ace = withSlots({ 3: 'U_B_CombatUniform_mcam;30Rnd_65x39_caseless_mag*3,ACE_Banana*1' });
  assert.equal(loadoutEventName(stripLoadout(raw), decodeSnapshot(ace)), 'ace-loadout');
  const aceRaw = copy(raw);
  aceRaw[3] = ['U_B_CombatUniform_mcam', [['ACE_fieldDressing', 1], ['30Rnd_65x39_caseless_mag', 3, 30]]];
  const settled = withSlots({ 3: 'U_B_CombatUniform_mcam;ACE_fieldDressing*1,30Rnd_65x39_caseless_mag*3' });
  const vanilla = withSlots({ 3: 'U_B_CombatUniform_mcam;FirstAidKit*1,30Rnd_65x39_caseless_mag*3' });
  assert.equal(loadoutEventName(stripLoadout(aceRaw), decodeSnapshot(vanilla)), 'ace-loadout');
  assert.match(windowFailures([vanilla, settled], '2:1', [{ name: 'spawn', from: 0, to: 2, count: 1, loadout: aceRaw }]).join('\n'), /FirstAidKit/);
  assert.deepEqual(boundSteps([vanilla, settled], '2:1', [{ name: 'spawn', at: 2, loadout: aceRaw }]), []);
});
