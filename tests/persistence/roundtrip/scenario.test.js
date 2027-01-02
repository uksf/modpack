const test = require('node:test');
const assert = require('node:assert/strict');
const { objectMismatches } = require('./scenario');

const line = detail => `14:13:29 [UKSF] (persistence) WARNING: Object ${detail}\n`;
const rounding = line("crate_1 field 'vectorDirUp': element[0] differs: numbers: profile=-0.00034935, api=-0.000349, diff=-3.50323e-07");

test('rounding in a position or a direction is not a mismatch', () => {
  assert.deepEqual(objectMismatches(rounding), []);
});

for (const detail of [
  "crate_1 field 'position': element[0] differs: numbers: profile=3040, api=3540, diff=-500",
  "crate_1 field 'vectorDirUp': element[0] differs: numbers: profile=1, api=0, diff=1",
  "crate_1 field 'position': array length: profile=3, api=0",
  "crate_1 field 'pylonLoadout': array length: profile=10, api=6",
]) {
  test(`reports ${detail}`, () => assert.deepEqual(objectMismatches(rounding + line(detail)), [detail]));
}

test('reports an object that only one side has', () => {
  assert.deepEqual(objectMismatches(line('crate_1: in profile only, missing from API') + line('crate_2: in API only, missing from profile')),
    ['crate_1 in profile only, missing from API', 'crate_2 in API only, missing from profile']);
});
