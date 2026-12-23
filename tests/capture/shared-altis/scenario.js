const { runBatch } = require('../session');
const { SETTLE, SWITCH, PANEL, settle, captureSwitch, panel } = require('../altis-proof');

const ROLES = ['server', 'hc:1', 'player'];
const CASES = [
  { id: 'capture-settle', script: 'capturesettle', roles: ROLES, waitRole: 'server', done: SETTLE, timeoutMs: 240e3, proof: settle },
  { id: 'capture-switch', script: 'captureswitch', roles: ROLES, waitRole: 'server', done: SWITCH, timeoutMs: 260e3, proof: (text, producers) => captureSwitch(text, producers) },
  { id: 'capture-panel', script: 'capturecosts', roles: ROLES, waitRole: 'server', done: PANEL, timeoutMs: 300e3, proof: text => panel(text) },
];

module.exports = run => runBatch(run, CASES, process.env.LANE3_CASES);
module.exports.CASES = CASES;
