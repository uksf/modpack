const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('seat mission logs each searchable marker through CBA', () => {
  const mission = fs.readFileSync(path.join(__dirname, '..', 'mission', 'captureseat.sqf'), 'utf8');
  assert.match(mission, /INFO_5\("\[LCSEAT\] done /);
  assert.match(mission, /WARNING\("\[LCSEAT\] partner timeout"\)/);
  assert.match(mission, /INFO_5\("\[LCSEAT\] swap /);
  assert.doesNotMatch(mission, /\bdiag_log\b/);
});
