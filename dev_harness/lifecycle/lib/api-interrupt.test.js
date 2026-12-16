const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./tempdirs');
const { interrupt, runInterruptible } = require('./interrupt');
const { Api } = require('./api');

test('interrupt during identity lookup stops and awaits the spawned API child', async () => {
  const root = tempDir('api-interrupt-');
  const project = path.join(root, 'UKSF.Api');
  const bin = path.join(project, 'bin', 'Debug', 'net11.0');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(project, 'UKSF.Api.csproj'), '<TargetFramework>net11.0</TargetFramework>');
  fs.writeFileSync(path.join(bin, 'UKSF.Api.dll'), '');
  const settings = path.join(project, 'appsettings.Development.json');
  fs.writeFileSync(settings, JSON.stringify({ appSettings: { secrets: { tokenKey: 'k'.repeat(64) } } }));
  let entered;
  const lookupStarted = new Promise(resolve => { entered = resolve; });
  let child;
  const api = new Api({ apiDir: root, port: 1234, out: root, log() {},
    spawnApi: () => { child = spawn(process.execPath, ['-e', 'process.stdin.resume()'], { stdio: 'pipe' }); return child; },
    identityLookup: (pid, signal) => new Promise((resolve, reject) => { entered(); signal.addEventListener('abort', () => reject(signal.reason), { once: true }); }),
  });
  try {
    const start = runInterruptible(() => api.start());
    await lookupStarted;
    interrupt();
    await assert.rejects(start, /run interrupted/);
    await api.stop();
    assert.ok(child.exitCode !== null || child.signalCode !== null);
    assert.equal(api.pid, 0);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
  }
});
