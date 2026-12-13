const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');

const CSC = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';

function wrapperExe() {
  const out = path.join(os.homedir(), '.agent-scratch', 'opdata-integration', 'server-wrap.exe');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  execFileSync(CSC, ['/nologo', `/out:${out}`, path.join(__dirname, 'server-wrap.cs')], { stdio: 'ignore' });
  return out;
}

function installServerWrap(serverDir, proxyUrl) {
  const exe = path.join(serverDir, 'arma3server_x64.exe');
  const real = path.join(serverDir, 'arma3server_x64.real.exe');
  if (!fs.existsSync(real)) fs.renameSync(exe, real);
  fs.copyFileSync(wrapperExe(), exe);
  fs.writeFileSync(path.join(serverDir, 'server-wrap.cfg'), `${proxyUrl}\n${real}\n`);
  return function restore() {
    fs.rmSync(path.join(serverDir, 'server-wrap.cfg'), { force: true });
    if (!fs.existsSync(real)) return;
    fs.copyFileSync(real, exe);
    fs.rmSync(real, { force: true });
  };
}

module.exports = { installServerWrap };
