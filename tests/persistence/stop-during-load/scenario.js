const fs = require('fs');
const path = require('path');
const { loadCancelProof } = require('../../support/lifecycle/proofs-admission');
const { stopAndCollect, persistenceDoc, recordOffline, assertProof } = require('../../support/lifecycle/scenario-run');

const SETTINGS = path.join(__dirname, 'lcSettings.sqf');

function cancelSettings(nested) {
  return `lc_objects = 5;\nlc_createOnce = true;\nlc_loadCancel = true;\nlc_loadCancelNested = ${nested};\n`;
}

module.exports = async function scenario(run) {
  const original = fs.readFileSync(SETTINGS, 'utf8');
  try {
    await stopAndCollect(run);
    run.assert('seed save stored 5 boxes', ((await persistenceDoc(run)) || { typeCounts: {} }).typeCounts.Box_NATO_Ammo_F, 5);
    await run.relaunch();
    await stopAndCollect(run);
    const control = await persistenceDoc(run);
    run.assert('a completed load is saved again', control && control.typeCounts.Box_NATO_Ammo_F, 5);
    for (const nested of [false, true]) {
      const label = nested ? 'nested inventory callback' : 'outer dispatch';
      fs.writeFileSync(SETTINGS, cancelSettings(nested));
      const mark = await run.mark('server');
      await run.relaunch();
      const cancel = await run.waitLog('server', /\[LCLOAD\] cancel box (\S+) pending (\d+) loaded (\S+)/, { mark, timeoutMs: 300e3 });
      const drained = await run.waitLog('server', /\[LCLOAD\] drained (\S+) pending (\d+) loaded (\S+)/, { mark, timeoutMs: 60e3 });
      const { text, exited } = await stopAndCollect(run, { frames: false });
      const offline = await recordOffline(run, 90e3);
      const after = await persistenceDoc(run);
      assertProof(run, loadCancelProof({ label, cancel: cancel.match, drained: drained.match, nested, exited, offline, text, control, after }));
    }
  } finally {
    fs.writeFileSync(SETTINGS, original);
  }
};
