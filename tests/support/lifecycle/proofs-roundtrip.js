const { diff } = require('../sqf');

const PLAYER_FIELDS = { vehicle: 1, loadout: 4, earplugs: 7, attached: 8, radios: 9 };
const WOUND_FIELDS = ['openwounds', 'bandagedwounds', 'stitchedwounds', 'bodypartdamage', 'fractures', 'tourniquets', 'bloodvolume', 'medications'];

function woundProblems(saved, restored) {
  const byName = pairs => Object.fromEntries((pairs || []).map(([key, value]) => [key, value]));
  const before = byName(saved);
  const after = byName(restored);
  if (!(before.ace_medical_openwounds || []).length) return ['the saved player had no open wound to restore'];
  return WOUND_FIELDS.flatMap(field => {
    const key = `ace_medical_${field}`;
    if (!(key in after)) return [`${field} missing after restore`];
    return diff(before[key], after[key], 1e-3).map(problem => `${field}: ${problem}`);
  });
}

function roundtripProof({ before, after, playerBefore, restored, playerUid, quadId, grenadeIds, deleted, grenadeBoxes, markers, custom, expected, redeployed }) {
  const checks = [
    ['captured objects before shutdown', Object.keys(before).length >= 5, String(Object.keys(before).length)],
    ['captured the player at disconnect', !!playerBefore[playerUid], Object.keys(playerBefore).join(',')],
    ['no persistent objects appear that were not saved', Object.keys(after).filter(id => !before[id]).length === 0, Object.keys(after).filter(id => !before[id]).join(',')],
    ['destroyed vehicle recorded as deleted', deleted.includes(quadId), `${quadId} in ${JSON.stringify(deleted)}`],
    ['deleted Eden object recorded as deleted', grenadeIds.length === 1 && deleted.includes(grenadeIds[0]), JSON.stringify(grenadeIds)],
    ['deleted Eden object stays deleted after reload', grenadeBoxes === '0', grenadeBoxes],
  ];
  const channels = Object.values(before).filter(data => data[1] === 'B_MRAP_01_hmg_F').map(data => data[11]);
  checks.push(['the saved vehicle has a changed rack radio channel', JSON.stringify(channels) === '[[5]]', JSON.stringify(channels)]);
  for (const [id, data] of Object.entries(before)) {
    const reloaded = after[id];
    const settledHeight = reloaded && Math.abs(data[2][2] - reloaded[2][2]) < 0.1;
    const settledOrientation = reloaded && diff(data[3], reloaded[3], 0.02).length === 0;
    const settled = reloaded && Object.assign([...reloaded], settledOrientation ? { 3: data[3] } : {}, settledHeight ? { 2: [reloaded[2][0], reloaded[2][1], data[2][2]] } : {});
    const problems = reloaded ? diff(data, settled, 2e-3) : ['missing after reload'];
    checks.push([`object ${data[1]} round-trips every field`, problems.length === 0, problems.slice(0, 6).join(' | ')]);
  }
  const poly = (markers || []).find(marker => marker[0] === '_USER_DEFINED #0/992/1');
  checks.push(['polyline marker reloads with its points', !!(poly && diff(poly[5], [3000, 3000, 3050.5, 3020.25, 3100, 2990]).length === 0), JSON.stringify(poly)]);
  checks.push(['deleted marker does not reload', !(markers || []).some(marker => marker[0] === '_USER_DEFINED #0/993/1'), (markers || []).map(marker => marker[0]).join(',')]);
  const customProblems = custom !== undefined && custom !== null && custom !== 'none' ? diff(expected, custom, 1e-6) : ['custom serializer data never loaded'];
  checks.push(['custom serializer data round-trips exactly', customProblems.length === 0, customProblems.join(' | ')]);
  checks.push(['player received redeploy data', redeployed, redeployed ? 'redeploy data present' : 'client timed out waiting']);
  const saved = playerBefore[playerUid];
  if (restored && saved) {
    for (const [field, index] of Object.entries(PLAYER_FIELDS)) {
      const problems = diff(saved[index], restored[index], 1e-3);
      checks.push([`player ${field} restored`, problems.length === 0, problems.slice(0, 4).join(' | ')]);
    }
    const distance = Math.hypot(...saved[0].map((value, index) => value - restored[0][index]));
    checks.push(['player position restored within 3 m', diff(saved[0], restored[0], 0).length === 0 || distance < 3, `${JSON.stringify(saved[0])} vs ${JSON.stringify(restored[0])}`]);
    const wounds = woundProblems(saved[6], restored[6]);
    checks.push(['player wounds, damage, and treatment restored', wounds.length === 0, wounds.slice(0, 4).join(' | ')]);
  } else {
    checks.push(['player state captured after redeploy', false, 'no playerRestored line']);
  }
  return checks;
}

module.exports = { roundtripProof, woundProblems };
