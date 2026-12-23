const fs = require('fs');
const path = require('path');
const { terminalProof } = require('../../support/lifecycle/proofs-persistence');
const { terminalShape } = require('../terminal-body');
const { requireCapability, awaitSeen, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

const STORED_SHAPE = JSON.parse(fs.readFileSync(path.join(__dirname, 'terminal-shape.json'), 'utf8'));

function sameShape(body) {
  const shape = body && terminalShape(body);
  return !!shape && ['session', 'data', 'object', 'player'].every(part => shape[part] === null || JSON.stringify(STORED_SHAPE[part]) === JSON.stringify(shape[part]));
}

module.exports = async function scenario(run) {
  requireCapability(run, 'save proxy in pass mode with the terminal request body (run.proxy)', run.proxy);
  await run.proxy.mode('pass');
  const ready = await awaitSeen(run, 'server', /\[LC\] remoteReady server \S+ client (\d{17})/, 240e3);
  run.assert('player reports ready', Boolean(ready.match), true);
  const { text, uid } = await stopAndCollect(run, { boxes: 5 });
  const body = await run.proxy.lastSaveBody();
  assertProof(run, terminalProof({ text, body, playerUid: uid, objects: 5, shapeMatches: sameShape(body) }));
};
