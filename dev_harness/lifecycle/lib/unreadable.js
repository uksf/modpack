const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { randomUUID } = require('crypto');

function unreadableRun() {
  const folder = path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry', `lanecheck-${randomUUID()}`);
  const account = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  fs.mkdirSync(folder, { recursive: true });
  try {
    execFileSync('icacls', [folder, '/deny', `${account}:(OI)(CI)(R)`], { encoding: 'utf8' });
    let denied = false;
    try { fs.readdirSync(folder); } catch (error) { if (error.code === 'EACCES' || error.code === 'EPERM') denied = true; else throw error; }
    if (!denied) throw new Error(`ACL did not deny directory reads for ${folder}`);
  } catch (error) {
    execFileSync('icacls', [folder, '/remove:d', account], { stdio: 'ignore' });
    fs.rmSync(folder, { recursive: true, force: true });
    throw error;
  }
  let removed = false;
  return {
    folder,
    remove() {
      if (removed) return;
      execFileSync('icacls', [folder, '/remove:d', account], { encoding: 'utf8' });
      fs.rmSync(folder, { recursive: true, force: true });
      removed = true;
    },
  };
}

module.exports = { unreadableRun };
