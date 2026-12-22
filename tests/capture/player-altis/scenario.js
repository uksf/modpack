const { runBatch } = require('../session');
const { captureObjects } = require('../objects-proof');
const { medical } = require('../altis-proof');

const ROLES = ['server', 'player'];
const CASES = [
  { id: 'capture-objects', script: 'captureobjects', roles: ROLES, waitRole: 'server', done: /\[LCOBJECTS\] done/, timeoutMs: 300e3, proof: captureObjects },
  { id: 'capture-medical', script: 'capturemedical', roles: ROLES, waitRole: 'server', done: /\[LCMED\] \(capture\) INFO: done/, timeoutMs: 300e3, proof: medical },
];

module.exports = run => runBatch(run, CASES, process.env.LANE3_CASES);
module.exports.CASES = CASES;
