const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const { readCli } = require('./cli');
const { Api } = require('./api');

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'api-path-')));
const uksf = path.join(home, '@uksf');
fs.mkdirSync(path.join(uksf, 'addons'), { recursive: true });
fs.mkdirSync(path.join(home, 'target', 'child'), { recursive: true });
fs.symlinkSync(path.join(home, 'target', 'child'), path.join(home, 'linked'), 'junction');

const callerDir = path.join(home, 'caller');
fs.mkdirSync(callerDir);
fs.writeFileSync(path.join(callerDir, 'caller-settings.json'), JSON.stringify({ appSettings: { secrets: { tokenKey: 'caller' } } }));
const originalCwd = process.cwd();
const originalSettings = process.env.LIFECYCLE_API_SETTINGS;
process.chdir(callerDir);
process.env.LIFECYCLE_API_SETTINGS = 'caller-settings.json';
test.after(() => {
  process.chdir(originalCwd);
  if (originalSettings === undefined) delete process.env.LIFECYCLE_API_SETTINGS;
  else process.env.LIFECYCLE_API_SETTINGS = originalSettings;
  fs.rmSync(home, { recursive: true, force: true });
});

function makeApiCheckout(folder) {
  const project = path.join(folder, 'UKSF.Api');
  const bin = path.join(project, 'bin', 'Debug', 'net11.0');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(project, 'UKSF.Api.csproj'), '<Project><PropertyGroup><TargetFramework>net11.0</TargetFramework></PropertyGroup></Project>');
  fs.writeFileSync(path.join(project, 'appsettings.Development.json'), JSON.stringify({ appSettings: { secrets: { tokenKey: 'key' } } }));
  fs.writeFileSync(path.join(bin, 'UKSF.Api.dll'), '');
  return path.join(bin, 'UKSF.Api.dll');
}

async function launchedDll(input) {
  const cwd = process.cwd();
  const callerOverride = process.env.LIFECYCLE_API_SETTINGS;
  delete process.env.LIFECYCLE_API_SETTINGS;
  process.chdir(home);
  let launch;
  try {
    const { opts, stderr } = readCli(['stop', '--api', input, '--api-port', '5511', '--uksf', uksf], { stop: { description: 'Website stop' } });
    assert.ok(opts, stderr);
    const api = new Api({ apiDir: opts.apiDir, port: 5511, out: home, log() {}, spawnApi: (command, args, options) => { launch = { command, args, options }; throw new Error('launch recorded'); } });
    await assert.rejects(api.start(), /launch recorded/);
  } finally {
    process.chdir(cwd);
    process.env.LIFECYCLE_API_SETTINGS = callerOverride;
  }
  assert.equal(launch.command, 'dotnet');
  return path.resolve(launch.options.cwd, launch.args[0]);
}

function refusedRun(input) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, TEMP: home, TMP: home, TMPDIR: home };
  delete env.LOCALAPPDATA;
  delete env.LIFECYCLE_API_SETTINGS;
  const before = fs.readdirSync(home);
  const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'run.js'), 'stop', '--api', input, '--api-port', '5511', '--uksf', uksf, '--out', 'captures'], { encoding: 'utf8', env, cwd: home, timeout: 30e3 });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith(`error: --api ${input} is not a directory\n\nusage: `), result.stderr);
  assert.deepEqual(fs.readdirSync(home), before);
}

const inputs = ['api', '-local-api', '-Z', '--captures', '--help', path.join(home, 'absolute-api')];

for (const input of inputs) {
  test(`--api ${input} launches the UKSF.Api.dll that the harness checked, with a relative LIFECYCLE_API_SETTINGS in the caller's environment`, async () => {
    const dll = makeApiCheckout(path.resolve(home, input));
    assert.equal(process.env.LIFECYCLE_API_SETTINGS, 'caller-settings.json');
    assert.equal(await launchedDll(input), dll);
  });
}

const canonicalOnly = ['linked', '..', 'canonical-only'].join(path.sep);
const rawOnly = ['linked', '..', 'raw-only'].join(path.sep);
const posix = process.platform !== 'win32';

test('on POSIX, --api through a link and .. launches the DLL from the folder past the link', { skip: !posix && 'POSIX resolves .. after it follows the link' }, async () => {
  const dll = makeApiCheckout(path.join(home, 'target', 'canonical-only'));
  assert.equal(await launchedDll(canonicalOnly), dll);
});

test('on POSIX, --api through a link and .. exits 2 with usage when only the lexical folder exists, and creates no output', { skip: !posix && 'POSIX resolves .. after it follows the link' }, () => {
  makeApiCheckout(path.join(home, 'raw-only'));
  refusedRun(rawOnly);
});

test('on Windows, --api through a junction and .. exits 2 with usage when only the folder past the junction exists, and creates no output', { skip: posix && 'Windows removes .. before it follows the junction' }, () => {
  makeApiCheckout(path.join(home, 'target', 'canonical-only'));
  refusedRun(canonicalOnly);
});

test('on Windows, --api through a junction and .. launches the DLL from the lexical folder', { skip: posix && 'Windows removes .. before it follows the junction' }, async () => {
  const dll = makeApiCheckout(path.join(home, 'raw-only'));
  assert.equal(await launchedDll(rawOnly), dll);
});
