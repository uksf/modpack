const { runBatch } = require('../session');
const { instantDeath, rapidSeat, ownershipReturn, uavLaser } = require('../vr-proof');

const CASES = [
  { id: 'capture-instant-death', script: 'capturelanes', roles: ['server'], done: /\[LCLANE\] done/, timeoutMs: 240e3, proof: instantDeath },
  { id: 'capture-rapid-seat', script: 'captureseat', roles: ['server'], done: /\[LCSEAT\] queued/, timeoutMs: 240e3, proof: rapidSeat },
  { id: 'capture-ownership-return', script: 'capturereturn', roles: ['server'], done: /\[LCRETURN\] done /, timeoutMs: 240e3, proof: ownershipReturn },
  { id: 'uavlaser', script: 'uavlaser', roles: ['server', 'hc:1', 'player'], waitRole: 'server', done: /\[LC\] laserDone /, timeoutMs: 300e3, proof: uavLaser },
];

module.exports = run => runBatch(run, CASES, process.env.LANE3_CASES);
module.exports.CASES = CASES;
