const test = require('node:test');
const assert = require('node:assert/strict');
const { stripLoadout, decodeSnapshot, windowFailures, offWindowFailures, areaReturnFailures, claimWindowFailures, kitFailures, expectProducers } = require('./loadout-rows');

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

const missingReturn = (id, name) => areaReturnFailures([off, on], id, { name, at: 2, loadout: raw });

test('a missing area-return row fails for a reverted player, an unchanged AI and a reverted AI', () => {
  assert.deepEqual(missingReturn('2:1', 'revert-on'), ['2:1 revert-on: expected 1 kind 47, got 0']);
  assert.deepEqual(missingReturn('2:9', 'plain-on'), ['2:9 plain-on: expected 1 kind 47, got 0']);
  assert.deepEqual(missingReturn('2:9', 'flip-on'), ['2:9 flip-on: expected 1 kind 47, got 0']);
});

const aceKit = { 3: 'U_B_CombatUniform_mcam;ACE_fieldDressing*1,30Rnd_65x39_caseless_mag*3' };
const aceRaw = copy(raw);
aceRaw[3] = ['U_B_CombatUniform_mcam', [['ACE_fieldDressing', 1], ['30Rnd_65x39_caseless_mag', 3, 30]]];

for (const [name, id] of [['spawn', '2:1'], ['respawn', '2:5']]) {
  test(`${name}: the first kind 47 is the observed kit, later mod rows are counted, the last is the settled kit`, () => {
    const rows = [withSlots({}, id), withSlots({ 9: 'ItemMap|ItemGPS|ACRE_PRC343|ItemCompass|ItemWatch|' }, id), withSlots(aceKit, id)];
    assert.deepEqual(kitFailures(rows, id, { name: `${name}-first`, loadout: raw }, [{ name, at: 3, loadout: aceRaw }]), []);
  });

  test(`${name}: a wrong kit then the right kit fails on the first row`, () => {
    const rows = [withSlots({ 6: 'H_Beret_blk' }, id), withSlots({}, id)];
    const failures = kitFailures(rows, id, { name: `${name}-first`, loadout: raw }, [{ name, at: 2, loadout: raw }]);
    assert.equal(failures.length, 1);
    assert.match(failures[0], new RegExp(`^${id} ${name}-first: first kind 47 .*H_Beret_blk`));
  });

  test(`${name}: a settled kit that differs from the last row fails`, () => {
    const rows = [withSlots({}, id)];
    assert.match(kitFailures(rows, id, { name: `${name}-first`, loadout: raw }, [{ name, at: 1, loadout: aceRaw }]).join(';'), new RegExp(`${id} ${name}: last kind 47`));
  });

  test(`${name}: an identical second first row fails`, () => {
    const rows = [withSlots({}, id), withSlots({}, id)];
    assert.deepEqual(kitFailures(rows, id, { name: `${name}-first`, loadout: raw }, []), [`${id} ${name}-first: duplicate first kind 47`]);
  });
}

test('a correct client row at respawn plus a duplicate on the server fails the producer check', () => {
  const row = withSlots({}, '2:5');
  const producers = [{ producerId: '3', rawRows: [row] }, { producerId: '1', rawRows: [row] }];
  assert.deepEqual(expectProducers(producers, '2:5', ['3']), ['2:5: rows on producers ["3","1"], expected ["3"]']);
  assert.deepEqual(expectProducers([producers[0]], '2:5', ['3']), []);
});

test('an ammo-only change that writes a row fails the empty ammo window', () => {
  const rows = [snapshot, snapshot];
  assert.deepEqual(windowFailures(rows, '2:1', [{ name: 'ammo', from: 1, to: 2, count: 0, loadout: raw }]), ['2:1 ammo: expected 0 kind 47, got 1']);
  assert.deepEqual(windowFailures([snapshot], '2:1', [{ name: 'ammo', from: 1, to: 1, count: 0, loadout: raw }]), []);
});
