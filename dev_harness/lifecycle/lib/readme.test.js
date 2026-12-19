const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { spawnSync } = require('child_process');

const env = { ...process.env };
delete env.LOCALAPPDATA;

function run(script, args) {
  return spawnSync(process.execPath, [path.join(__dirname, '..', script), ...args], { encoding: 'utf8', env, timeout: 30e3 });
}

test('every README run example passes the documented --game-port 2452 and --server-api-port 7200', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const runs = readme.match(/^node dev_harness\/lifecycle\/run\.js (?!list).*$/gm);
  assert.equal(runs.length, 2);
  for (const example of runs) assert.ok(example.includes('--game-port 2452 --server-api-port 7200'), example);
});

test('README examples name real scenarios and options that run.js --help lists', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const help = run('run.js', ['--help']).stdout;
  const listed = new Set(run('run.js', ['list']).stdout.split('\n').map(line => line.split(' ')[0]));
  const examples = readme.match(/^node dev_harness\/lifecycle\/\S+ .*$/gm);
  assert.equal(examples.length, 4);
  for (const example of examples) {
    const [, script, ...args] = example.split(' ');
    const names = script.endsWith('/pack-owner.js') ? [args[0]] : args.filter((arg, index) => !arg.startsWith('-') && !args[index - 1]?.startsWith('--') && arg !== 'list');
    for (const name of names) assert.ok(listed.has(name), `README example uses unknown scenario ${name}`);
    for (const flag of args.filter(arg => arg.startsWith('--'))) assert.ok(help.includes(`${flag} `), `README example uses ${flag}, which the help does not list`);
  }
  for (const flag of readme.match(/`--[a-z-]+/g).map(text => text.slice(1))) {
    assert.ok(help.includes(flag), `README names ${flag}, which the help does not list`);
  }
});

const runSetup = ['An Arma 3 client install for scenarios that launch a player client, such as `stop` and `capture-medical`', '`arma3_x64.exe` from `B:/Steam/steamapps/common/Arma 3`', 'set the `ARMA` environment variable to its folder', '`hemtt` on `PATH`', 'populated `devLocal` source database', '`SERVER_PATH_DEV` (the folder with `arma3server_x64.exe`)', '`MISSIONS_PATH`', 'playable combat unit', '`gameServers` record named `Dev`', '`appSettings.secrets.tokenKey`', '`SERVER_HEADLESS_NAMES` must hold a comma-separated list', 'give at least 2 names', 'A local folder for every entry in the `mods` list of the `Dev` server record', '`<mod-root>/<mod name>` when you pass `--mod-root`, else the path stored in the record', 'packed `UKSFTemplate.VR.pbo` in the `MISSIONS_PATH` folder', '`@uksf` build with an `addons` folder', 'Pass free ports for `--game-port` and `--server-api-port`', 'The examples use 2452 and 7200', 'copies only the `Dev` record', 'collides for every scenario with at least one headless client', 'A scenario with no headless clients uses only port 7100'];
const exampleSetup = [
  ['node dev_harness/lifecycle/run.js list', []],
  ['node dev_harness/lifecycle/run.js stop ', runSetup],
  ['node dev_harness/lifecycle/run.js capture-medical restart ', [...runSetup, 'For `--no-build`: an existing Debug build of the API, `UKSF.Api/bin/Debug/<TargetFramework>/UKSF.Api.dll`', 'The `--no-build` example needs the prebuilt `UKSF.Api.dll`']],
  ['node dev_harness/lifecycle/pack-owner.js ', ['`pack-owner.js` needs only `hemtt` and a packed template PBO', '`UKSFTemplate.VR.pbo` is a packed template PBO that you supply']],
];

test('every README example has its setup documented in the README', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const examples = readme.match(/^node dev_harness\/lifecycle\/\S+ .*$/gm);
  for (const example of examples) {
    const rows = exampleSetup.filter(([prefix]) => example.startsWith(prefix));
    assert.equal(rows.length, 1, `README example has no setup row: ${example}`);
    for (const text of rows[0][1]) assert.ok(readme.includes(text), `README lacks "${text}" for ${example}`);
  }
});
