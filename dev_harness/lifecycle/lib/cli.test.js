const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const { spawn, spawnSync } = require('child_process');
const { readCli } = require('./cli');
const { SCENARIOS } = require('../scenarios');

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lifecycle-cli-')));
const apiDir = path.join(home, 'api');
const uksf = path.join(home, '@uksf');
fs.mkdirSync(apiDir);
fs.mkdirSync(path.join(uksf, 'addons'), { recursive: true });
const env = { ...process.env, HOME: home, USERPROFILE: home, ARMA_GPU_LOCK: path.join(home, 'gpu.lock'), TEMP: home, TMP: home, TMPDIR: home };
delete env.LOCALAPPDATA;
const apiFile = path.join(home, 'api-file');
fs.writeFileSync(apiFile, '');
const uksfFile = path.join(home, 'uksf-file');
fs.mkdirSync(uksfFile);
fs.writeFileSync(path.join(uksfFile, 'addons'), '');
fs.mkdirSync(path.join(home, '-local-api'));
fs.mkdirSync(path.join(home, '-local-build', 'addons'), { recursive: true });
fs.mkdirSync(path.join(home, '-mods', '@uksf', 'addons'), { recursive: true });
for (const folder of ['-Z', '--captures', '--help']) {
  fs.mkdirSync(path.join(home, folder, 'addons'), { recursive: true });
  fs.mkdirSync(path.join(home, folder, '@uksf', 'addons'), { recursive: true });
}
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

function run(script, args) {
  return spawnSync(process.execPath, [path.join(__dirname, '..', script), ...args], { encoding: 'utf8', env, cwd: home, timeout: 30e3 });
}

function runWithFullPipes(script, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', script), ...args], { env, cwd: home, stdio: ['ignore', 'pipe', 'pipe'] });
    const output = { stdout: '', stderr: '' };
    let status = null;
    let draining = false;
    const drain = () => {
      if (draining) return;
      draining = true;
      child.stdout.setEncoding('utf8').on('data', text => { output.stdout += text; });
      child.stderr.setEncoding('utf8').on('data', text => { output.stderr += text; });
    };
    const blocked = setTimeout(drain, 5e3);
    child.on('error', reject);
    child.on('exit', code => { status = code; clearTimeout(blocked); drain(); });
    child.on('close', () => resolve({ status, ...output }));
  });
}

const before = new Set(fs.readdirSync(home));
const created = () => fs.readdirSync(home).filter(entry => !before.has(entry));
const scenarios = { stop: { description: 'Website stop' }, 'late-player': { description: 'Late player' } };

for (const flag of ['--help', '-h']) {
  test(`run.js ${flag} without LOCALAPPDATA prints the scenarios, flags, entrypoints, and an example, and creates nothing`, () => {
    const result = run('run.js', [flag, '--api', apiDir]);
    assert.equal(result.status, 0, result.stderr);
    for (const text of ['--api <dir>', '--api-port <port>', '--uksf <dir>', '--out <dir>', '--game-port', '--server-api-port', '--no-build', '--allow-focus', 'pack-owner.js', 'run-s11.js', 'There is no --scratch flag']) {
      assert.ok(result.stdout.includes(text), `help lacks "${text}"`);
    }
    assert.match(result.stdout, /^ {2}stop +Website stop/m);
    assert.match(result.stdout, /^ {2}owner-capture-player +Scripted player movement/m);
    assert.match(result.stdout, /Example:\n {2}node dev_harness\/lifecycle\/run\.js stop --api \S+ --uksf \S+ --api-port 5511 --game-port 2452 --server-api-port 7200 --out \S+/);
    assert.equal(result.stderr, '');
    assert.deepEqual(created(), []);
  });
}

const failures = [
  ['an unknown scenario', ['s11', '--api', apiDir, '--api-port', '5511', '--uksf', uksf], 'error: unknown scenario: s11. The run-sN.js history runners were removed'],
  ['an unknown flag', ['stop', '--scratch', home, '--api', apiDir, '--api-port', '5511'], 'error: unknown option --scratch (use --out <dir> for the run output)'],
  ['a missing --api-port', ['stop', '--api', apiDir, '--uksf', uksf], 'error: missing required option: --api-port'],
  ['missing --api and --api-port', ['stop'], 'error: missing required option: --api, --api-port'],
  ['no scenario', ['--api', apiDir, '--api-port', '5511'], 'error: no scenario given'],
  ['a flag with no value', ['stop', '--api', apiDir, '--api-port'], 'error: --api-port needs a value'],
  ['a port that is not a number', ['stop', '--api', apiDir, '--api-port', 'abc'], 'error: --api-port needs a port number from 1 to 65535, got "abc"'],
  ['the shared API port', ['stop', '--api', apiDir, '--api-port', '5510', '--uksf', uksf], 'error: --api-port 5510 is the shared API port; give an isolated port'],
  ['a missing API checkout', ['stop', '--api', path.join(home, 'nope'), '--api-port', '5511', '--uksf', uksf], `error: --api ${path.join(home, 'nope')} is not a directory`],
  ['an ordinary file as the API checkout', ['stop', '--api', apiFile, '--api-port', '5511', '--uksf', uksf], `error: --api ${apiFile} is not a directory`],
  ['an ordinary file as the addons folder', ['stop', '--api', apiDir, '--api-port', '5511', '--uksf', uksfFile], `error: no @uksf build at ${uksfFile} (pass --uksf <dir with an addons folder>)`],
  ['--scratch on its own', ['--scratch', 'x'], 'error: unknown option --scratch (use --out <dir> for the run output)'],
  ['a value flag at the end', ['stop', '--api', apiDir, '--uksf', uksf, '--api-port', '5511', '--out'], 'error: --out needs a value'],
  ['--api-port 0', ['stop', '--api', apiDir, '--api-port', '0', '--uksf', uksf], 'error: --api-port needs a port number from 1 to 65535, got "0"'],
  ['the save proxy port with terminal-save', ['terminal-save', '--api', apiDir, '--api-port', '5520', '--uksf', uksf], 'error: --api-port 5520 is the harness save proxy port, which terminal-save uses; give another port'],
  ['the save proxy port with stop and terminal-save', ['stop', 'terminal-save', '--api', apiDir, '--api-port', '5520', '--uksf', uksf], 'error: --api-port 5520 is the harness save proxy port, which terminal-save uses; give another port'],
  ['the save proxy port with all', ['all', '--api', apiDir, '--api-port', '5520', '--uksf', uksf], 'error: --api-port 5520 is the harness save proxy port, which partial-save uses; give another port'],
  ['an overlong --api path', ['stop', '--api', 'a'.repeat(5000), '--api-port', '5511', '--uksf', uksf], `error: --api ${'a'.repeat(5000)} is not a directory`],
  ['an overlong --uksf path', ['stop', '--api', apiDir, '--api-port', '5511', '--uksf', path.join(home, 'a'.repeat(5000))], `error: no @uksf build at ${path.join(home, 'a'.repeat(5000))} (pass --uksf <dir with an addons folder>)`],
  ['an option as the --api-port value', ['stop', '--api', apiDir, '--uksf', uksf, '--api-port', '--out', 'x'], 'error: --api-port needs a port number from 1 to 65535, got "--out"'],
  ['a missing @uksf build', ['stop', '--api', apiDir, '--api-port', '5511', '--uksf', home], `error: no @uksf build at ${home} (pass --uksf <dir with an addons folder>)`],
  ['an inherited property name', ['constructor', '--api', apiDir, '--api-port', '5511', '--uksf', uksf], 'error: unknown scenario: constructor'],
  ['an inherited property name after a valid one', ['stop', 'toString', '--api', apiDir, '--api-port', '5511', '--uksf', uksf], 'error: unknown scenario: toString'],
  ['a typo next to all', ['all', 's11', '--api', apiDir, '--api-port', '5511', '--uksf', uksf], 'error: unknown scenario: s11. The run-sN.js history runners were removed'],
  ['a name after list', ['list', 's11'], 'error: list takes no scenario names, got: s11'],
];

const pipeCases = [
  ['--help', ['--help']],
  ['-h', ['-h']],
  ['an unknown scenario', ['s11']],
  ['an unknown flag', ['stop', '--scratch', home]],
  ['missing required flags', ['stop']],
];

for (const [label, args] of pipeCases) {
  test(`run.js writes the full usage text for ${label} when the reader drains its pipes only after exit`, async () => {
    const expected = run('run.js', args);
    const result = await runWithFullPipes('run.js', args);
    assert.equal(result.status, expected.status);
    assert.equal(result.stdout, expected.stdout);
    assert.equal(result.stderr, expected.stderr);
    assert.match(expected.status === 0 ? result.stdout : result.stderr, /Example:\n {2}node dev_harness\/lifecycle\/run\.js stop .*\n$/);
    assert.deepEqual(created(), []);
  });
}

for (const [label, args, message] of failures) {
  test(`run.js without LOCALAPPDATA exits 2 with usage for ${label} and creates nothing`, () => {
    const result = run('run.js', args);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.startsWith(`${message}\n\nusage: node dev_harness/lifecycle/run.js`), result.stderr);
    assert.match(result.stderr, /^ {2}stop +Website stop/m);
    assert.equal(result.stdout, '');
    assert.deepEqual(created(), []);
  });
}

test('readCli returns the run options for a valid command line', () => {
  const result = readCli(['stop', 'late-player', '--api', apiDir, '--api-port', '5511', '--uksf', uksf, '--out', 'out', '--game-port', '2500', '--no-build', '--allow-focus'], scenarios);
  assert.deepEqual(result, { opts: { names: ['stop', 'late-player'], build: false, keepFocus: false, apiDir, apiPort: 5511, uksfPath: uksf, out: 'out', gamePort: 2500, serverApiPort: 7100 } });
});

const hyphenPaths = [
  ['--api', '-local-api', opts => opts.apiDir, path.join(home, '-local-api')],
  ['--api', '-Z', opts => opts.apiDir, path.join(home, '-Z')],
  ['--api', '--captures', opts => opts.apiDir, path.join(home, '--captures')],
  ['--uksf', '-local-build', opts => opts.uksfPath, path.join(home, '-local-build')],
  ['--uksf', '-Z', opts => opts.uksfPath, path.join(home, '-Z')],
  ['--uksf', '--captures', opts => opts.uksfPath, path.join(home, '--captures')],
  ['--mod-root', '-mods', opts => [opts.modRoot, opts.uksfPath], ['-mods', path.join(home, '-mods', '@uksf')]],
  ['--mod-root', '-Z', opts => [opts.modRoot, opts.uksfPath], ['-Z', path.join(home, '-Z', '@uksf')]],
  ['--mod-root', '--captures', opts => [opts.modRoot, opts.uksfPath], ['--captures', path.join(home, '--captures', '@uksf')]],
  ['--out', '-captures', opts => opts.out, '-captures'],
  ['--out', '-Z', opts => opts.out, '-Z'],
  ['--out', '--captures', opts => opts.out, '--captures'],
  ['--api', '--help', opts => opts.apiDir, path.join(home, '--help')],
  ['--uksf', '--help', opts => opts.uksfPath, path.join(home, '--help')],
  ['--mod-root', '--help', opts => [opts.modRoot, opts.uksfPath], ['--help', path.join(home, '--help', '@uksf')]],
  ['--out', '--no-build', opts => [opts.out, opts.build], ['--no-build', true]],
];

for (const [flag, value, pick, expected] of hyphenPaths) {
  test(`readCli accepts the relative path ${value} for ${flag}`, () => {
    const settings = { '--api': apiDir, '--uksf': uksf, [flag]: value };
    if (flag === '--mod-root') delete settings['--uksf'];
    const cwd = process.cwd();
    process.chdir(home);
    try {
      const result = readCli(['stop', '--api-port', '5511', ...Object.entries(settings).flat()], scenarios);
      assert.deepEqual(pick(result.opts), expected, result.stderr);
    } finally {
      process.chdir(cwd);
    }
  });
}

test('readCli accepts --api-port 5520 when no selected scenario uses the save proxy', () => {
  const result = readCli(['stop', '--api', apiDir, '--api-port', '5520', '--uksf', uksf], SCENARIOS);
  assert.equal(result.opts?.apiPort, 5520, result.stderr);
});

const zeroPorts = [
  ['--game-port', opts => opts.gamePort, 2412],
  ['--server-api-port', opts => opts.serverApiPort, 7100],
];

for (const [flag, pick, expected] of zeroPorts) {
  test(`readCli takes ${flag} 0 as the default port ${expected}`, () => {
    const result = readCli(['stop', '--api', apiDir, '--api-port', '5511', '--uksf', uksf, flag, '0'], scenarios);
    assert.equal(pick(result.opts), expected, result.stderr);
  });
}

test('readCli expands all and uses <mod-root>/@uksf when --uksf is absent', () => {
  const result = readCli(['all', '--api', apiDir, '--api-port', '5511', '--mod-root', home], scenarios);
  assert.deepEqual(result.opts.names, ['stop', 'late-player']);
  assert.equal(result.opts.uksfPath, uksf);
});

test('readCli lists the scenarios without required options', () => {
  assert.deepEqual(readCli(['list'], scenarios), { exit: 0, stdout: `stop                 Website stop\nlate-player          Late player` });
});

for (const flag of ['--help', '-h']) {
  test(`pack-owner.js ${flag} without LOCALAPPDATA exits 0 and names the scenarios`, () => {
    const result = run('pack-owner.js', [flag]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^usage: node dev_harness\/lifecycle\/pack-owner\.js <scenario>/);
    assert.match(result.stdout, /Scenarios: .*\bstop\b/);
    assert.deepEqual(created(), []);
  });
}

test('pack-owner.js exits 2 for an inherited property name', () => {
  const result = run('pack-owner.js', ['constructor', 'a.pbo', 'b.pbo']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^error: unknown scenario: constructor\n\nusage: /);
  assert.deepEqual(created(), []);
});

const packOwnerFailures = [
  ['an empty scenario name', ['', apiFile, 'b.pbo'], 'error: missing scenario name'],
  ['a player value other than true or false', ['stop', 'a.pbo', 'b.pbo', 'yes'], 'error: player must be true or false, got: yes'],
  ['extra arguments', ['stop', 'a.pbo', 'b.pbo', 'true', 'extra'], 'error: unexpected arguments: extra'],
];

for (const [label, args, message] of packOwnerFailures) {
  test(`pack-owner.js exits 2 with usage for ${label}`, () => {
    const result = run('pack-owner.js', args);
    assert.equal(result.status, 2);
    assert.ok(result.stderr.startsWith(`${message}\n\nusage: node dev_harness/lifecycle/pack-owner.js`), result.stderr);
    assert.deepEqual(created(), []);
  });
}

test('pack-owner.js exits 2 and names an unknown scenario', () => {
  const result = run('pack-owner.js', ['s11', 'a.pbo', 'b.pbo']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^error: unknown scenario: s11\n\nusage: /);
});
