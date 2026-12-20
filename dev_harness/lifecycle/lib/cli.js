const fs = require('fs'), path = require('path');
const { saveProxyPort } = require('./harness-config');

const RESERVED_API_PORT = 5510;
const DEFAULT_GAME_PORT = 2412;
const DEFAULT_SERVER_API_PORT = 7100;
const DEFAULT_UKSF = path.join(__dirname, '..', '..', '..', '.hemttout', 'dev');
const VALUE_FLAGS = {
  '--api': 'apiDir',
  '--uksf': 'uksfPath',
  '--mod-root': 'modRoot',
  '--out': 'out',
  '--api-port': 'apiPort',
  '--game-port': 'gamePort',
  '--server-api-port': 'serverApiPort',
};
const PORT_FLAGS = new Set(['--api-port', '--game-port', '--server-api-port']);
const DEFAULTED_PORT_FLAGS = new Set(['--game-port', '--server-api-port']);
const SWITCH_FLAGS = { '--no-build': ['build', false], '--allow-focus': ['keepFocus', false] };

class UsageError extends Error {}

function usage(scenarios) {
  const width = Math.max(...Object.keys(scenarios).map(name => name.length)) + 2;
  const list = Object.entries(scenarios).map(([name, s]) => `  ${name.padEnd(width)}${s.description}`).join('\n');
  return `usage: node dev_harness/lifecycle/run.js <scenario...|all> --api <dir> --api-port <port> [options]
       node dev_harness/lifecycle/run.js list
       node dev_harness/lifecycle/run.js --help

Runs lifecycle scenarios against an isolated local API (devLocal) that launches a fresh
"LifecycleTest-<run>" server record, inserted for each scenario and deleted by its id. A save proxy
scenario passes the proxy address to the API as GameServers__ApiUrl, the URL it gives launched servers.
Needs Windows, python, powershell, and non-elevated Steam for the player client. Harness Arma windows
are pushed back when they take focus unless --allow-focus is given.

Required:
  <scenario...>              one or more scenario names from the list below, or all
  --api <dir>                UKSF API checkout that holds UKSF.Api/appsettings.Development.json
  --api-port <port>          free port for the isolated API. ${RESERVED_API_PORT} (the shared API) is refused, and so is
                             ${saveProxyPort} (the harness save proxy) when a selected scenario uses the save proxy

Options:
  --uksf <dir>               @uksf build with an addons folder (default: <repo>/.hemttout/dev, or <mod-root>/@uksf)
  --mod-root <dir>           folder that holds every @mod the server loads
  --out <dir>                run output and logs (default: ~/.agent-scratch/lifecycle/<timestamp>). There is no --scratch flag
  --game-port <port>         game server port (default: ${DEFAULT_GAME_PORT}; 0 also selects it)
  --server-api-port <port>   first server API port; each headless client takes the next port
                             (default: ${DEFAULT_SERVER_API_PORT}; 0 also selects it)
  --no-build                 do not build the API before the run
  --allow-focus              let harness Arma windows keep focus
  -h, --help                 print this help and exit

Each value flag takes the next token as its value, so a relative path may start with a hyphen.

Ports: the isolated database copies only the Dev gameServers record from devLocal. The test server is
refused when its game port equals the Dev port, or when its server API range (the server API port up
to that port plus the scenario's headless client count) overlaps the Dev range. With a Dev record on
game port 2412 and server API port 7101, the default game port collides, and the default server API
port 7100 collides for every scenario with at least one headless client. Pass free ports for both.

Other entrypoints:
  node dev_harness/lifecycle/pack-owner.js <scenario> <UKSFTemplate.VR.pbo> <out.pbo> [true|false]
      packs one scenario mission into a PBO without a run
  No run-sN.js runners exist (run-s11.js and the other history runners were removed). Every scenario runs through run.js.

Scenarios:
${list}

Example:
  node dev_harness/lifecycle/run.js stop --api C:/repos/api --uksf C:/repos/modpack/.hemttout/dev --api-port 5511 --game-port 2452 --server-api-port 7200 --out ~/.agent-scratch/lifecycle/stop`;
}

function parsePort(flag, value) {
  const port = Number(value);
  const lowest = DEFAULTED_PORT_FLAGS.has(flag) ? 0 : 1;
  if (!Number.isInteger(port) || port < lowest || port > 65535) throw new UsageError(`${flag} needs a port number from ${lowest} to 65535, got "${value}"`);
  return port;
}

function scratchHint(option) {
  return option === '--scratch' ? ' (use --out <dir> for the run output)' : '';
}

function resolveDirectory(target) {
  try {
    const resolved = fs.realpathSync.native(target);
    return isDirectory(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function isDirectory(target) {
  try {
    return fs.statSync(target, { throwIfNoEntry: false })?.isDirectory() === true;
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  const opts = { names: [], build: true, keepFocus: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (Object.hasOwn(VALUE_FLAGS, arg)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} needs a value`);
      opts[VALUE_FLAGS[arg]] = PORT_FLAGS.has(arg) ? parsePort(arg, value) : value;
    } else if (Object.hasOwn(SWITCH_FLAGS, arg)) {
      const [key, value] = SWITCH_FLAGS[arg];
      opts[key] = value;
    } else if (arg.startsWith('-')) {
      throw new UsageError(`unknown option ${arg}${scratchHint(arg)}`);
    } else {
      opts.names.push(arg);
    }
  }
  return opts;
}

function validate(opts, scenarios) {
  if (opts.names[0] === 'list') {
    if (opts.names.length > 1) throw new UsageError(`list takes no scenario names, got: ${opts.names.slice(1).join(', ')}`);
    return { list: true };
  }
  if (!opts.names.length) throw new UsageError('no scenario given');
  const unknown = opts.names.filter(name => name !== 'all' && !Object.hasOwn(scenarios, name));
  if (unknown.length) {
    const history = unknown.some(name => /^s\d+$/.test(name)) ? '. The run-sN.js history runners were removed' : '';
    throw new UsageError(`unknown scenario: ${unknown.join(', ')}${history}`);
  }
  const names = opts.names.includes('all') ? Object.keys(scenarios) : opts.names;
  const missing = [['--api', opts.apiDir], ['--api-port', opts.apiPort]].filter(([, value]) => value === undefined).map(([flag]) => flag);
  if (missing.length) throw new UsageError(`missing required option: ${missing.join(', ')}`);
  if (opts.apiPort === RESERVED_API_PORT) throw new UsageError(`--api-port ${RESERVED_API_PORT} is the shared API port; give an isolated port`);
  const proxied = names.find(name => scenarios[name].scenario?.saveProxy);
  if (opts.apiPort === saveProxyPort && proxied) throw new UsageError(`--api-port ${saveProxyPort} is the harness save proxy port, which ${proxied} uses; give another port`);
  const apiDir = resolveDirectory(opts.apiDir);
  if (!apiDir) throw new UsageError(`--api ${opts.apiDir} is not a directory`);
  const uksfPath = path.resolve(opts.uksfPath || (opts.modRoot ? path.join(opts.modRoot, '@uksf') : DEFAULT_UKSF));
  if (!isDirectory(path.join(uksfPath, 'addons'))) throw new UsageError(`no @uksf build at ${uksfPath} (pass --uksf <dir with an addons folder>)`);
  return { ...opts, names, apiDir, uksfPath, gamePort: opts.gamePort || DEFAULT_GAME_PORT, serverApiPort: opts.serverApiPort || DEFAULT_SERVER_API_PORT };
}

function readCli(argv, scenarios) {
  try {
    const parsed = parseArgs(argv);
    if (parsed.help) return { exit: 0, stdout: usage(scenarios) };
    const opts = validate(parsed, scenarios);
    if (opts.list) return { exit: 0, stdout: Object.entries(scenarios).map(([name, s]) => `${name.padEnd(20)} ${s.description}`).join('\n') };
    return { opts };
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    return { exit: 2, stderr: `error: ${error.message}\n\n${usage(scenarios)}` };
  }
}

module.exports = { readCli, usage };
