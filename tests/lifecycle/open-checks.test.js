const assert = require('node:assert/strict');
const test = require('node:test');
const { sealResults } = require('./open-checks');

test('seal results are grouped by producer and late or other lines are ignored', () => {
  const text = '[UKSF] (lifecycle) INFO: seal 2 done ["run","2",3,"ab"]\n[UKSF] (lifecycle) INFO: seal 3 done []\n[UKSF] (lifecycle) WARNING: seal late 4 done []\n[UKSF] (lifecycle) WARNING: seal 5 timeout\n[UKSF] (lifecycle) INFO: seal 2 failed []\n[UKSF] (telemetry) INFO: seal begin producer 1 tick 1 sealed before false\n[UKSF] (lifecycle) INFO: seal 6 departed []\n[UKSF] (lifecycle) INFO: seal 7 sealed ["run","7",1,"cd"]\n[LC] seal 8 done []\n';
  assert.deepEqual(sealResults(text), { 2: ['done', 'failed'], 3: ['done'], 5: ['timeout'], 6: ['departed'], 7: ['sealed'] });
});
