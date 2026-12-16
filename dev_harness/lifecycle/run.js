#!/usr/bin/env node
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');
const { acquire } = require('../client/gpulock');
const { Api, build, settingsPath } = require('./lib/api');
const { Run } = require('./lib/session');
const { SCENARIOS } = require('./scenarios');
const { startFocusGuard } = require('../lib/focus-guard');
const { startSaveProxy } = require('./lib/save-proxy');
const { commandPassword, saveProxyPort } = require('./lib/harness-config');
const { removePlayerSpools, pruneServerLogs, unlinkTelemetryJunction } = require('./lib/leftovers');
const { FIXED_SERVER } = require('./lib/scratch');
const { waitForProcesses, cleanupSteps } = require('./lib/cleanup');

const USAGE = `usage: node run.js <scenario...|all|list> --api <api checkout> [--uksf <@uksf build>] [--mod-root <repo with every @mod>] [--out <dir>] [--no-build] [--keep-data] [--allow-focus] --api-port <port> [--game-port <port>] [--server-api-port <port>]

Runs lifecycle scenarios against an isolated local API (devLocal) that launches a fresh
"LifecycleTest-<run>" server record, inserted for each scenario and deleted by its id. A save proxy
scenario passes the proxy address to the API as GameServers__ApiUrl, the URL it gives launched servers. Needs non-elevated Steam for the player client. Harness Arma windows are pushed back when they take
focus unless --allow-focus is given.`;

function removeRunProfiles(profiles, serverName) {
  if (!profiles || !serverName || !fs.existsSync(profiles)) return;
  for (const entry of fs.readdirSync(profiles)) {
    if (entry.startsWith(serverName)) fs.rmSync(path.join(profiles, entry), { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const opts = { names: [], build: true, keepData: false, keepFocus: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--api') opts.apiDir = argv[++i];
    else if (a === '--uksf') opts.uksfPath = argv[++i];
    else if (a === '--mod-root') opts.modRoot = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--no-build') opts.build = false;
    else if (a === '--keep-data') opts.keepData = true;
    else if (a === '--allow-focus') opts.keepFocus = false;
    else if (a === '--api-port') opts.apiPort = Number(argv[++i]);
    else if (a === '--game-port') opts.gamePort = Number(argv[++i]);
    else if (a === '--server-api-port') opts.serverApiPort = Number(argv[++i]);
    else if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0); }
    else opts.names.push(a);
  }
  return opts;
}

(async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.names[0] === 'list') {
    for (const [name, s] of Object.entries(SCENARIOS)) console.log(`${name.padEnd(20)} ${s.description}`);
    return;
  }
  const names = opts.names.includes('all') ? Object.keys(SCENARIOS) : opts.names;
  const unknown = names.filter(n => !SCENARIOS[n]);
  if (!names.length || unknown.length || !opts.apiDir) { console.error(unknown.length ? `unknown scenario: ${unknown.join(', ')}` : USAGE); process.exit(2); }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = path.resolve(opts.out || path.join(os.homedir(), '.agent-scratch', 'lifecycle', stamp));
  fs.mkdirSync(out, { recursive: true });
  const log = msg => { const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`; console.log(line); fs.appendFileSync(path.join(out, 'run.log'), line + '\n'); };
  const settings = settingsPath(opts.apiDir);
  const databaseName = `lifecycle_${crypto.randomUUID().replace(/-/g, '')}`;
  let isolated = false;
  let mongo = null;
  const db = (op, args = {}) => {
    const env = { ...process.env };
    if (isolated) {
      env.LIFECYCLE_DB_NAME = databaseName;
      env.LIFECYCLE_DB_URI = mongo.uri;
    }
    else delete env.LIFECYCLE_DB_NAME;
    return JSON.parse(execFileSync('python', [path.join(__dirname, 'lib', 'db.py'), settings, op, JSON.stringify(args)], { encoding: 'utf8', env }));
  };

  const vars = db('vars', { keys: ['SERVER_PATH_PROFILES', 'SERVER_PATH_DEV', 'SERVER_PATH_CONFIGS', 'SERVER_PATH_PERF', 'MISSIONS_PATH', 'SERVER_HEADLESS_NAMES'] });
  if (!opts.apiPort || opts.apiPort === 5510) throw new Error('an isolated API port other than 5510 is required');
  const ctx = {
    out, log, db, vars, hcNames: String(vars.SERVER_HEADLESS_NAMES || '').split(',').map(s => s.trim()).filter(Boolean), gamePort: opts.gamePort || 2412, serverApiPort: opts.serverApiPort || 7100,
    modRoot: opts.modRoot ? path.resolve(opts.modRoot) : null,
    uksfPath: path.resolve(opts.uksfPath || (opts.modRoot ? path.join(opts.modRoot, '@uksf') : path.join(__dirname, '..', '..', '.hemttout', 'dev'))),
  };
  if (!fs.existsSync(path.join(ctx.uksfPath, 'addons'))) { console.error(`no @uksf build at ${ctx.uksfPath}`); process.exit(2); }

  const release = await acquire('lifecycle harness', { handleSignals: false });
  const startedAt = Date.now();
  const dismisser = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lib', 'dismiss-acre.ps1'),
    '-Seconds', '86400', '-ParentPid', String(process.pid), '-Log', path.join(out, 'acre-dialogs.log')], { stdio: 'ignore', windowsHide: true });
  ctx.runToken = `lcrun-${process.pid}-${Date.now().toString(36)}`;
  ctx.focusGuard = opts.keepFocus ? startFocusGuard({ token: ctx.runToken, log: path.join(out, 'focus.log') }) : { track() {}, stop() {} };
  const results = [];
  const scratchRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lifecycle-'));
  log(`run scratch ${scratchRoot} token ${ctx.runToken}`);
  let activeRun = null;
  let paths = null;
  const { stage, clearMissions, apiEnv } = require('./lib/scratch');
  const removeRunSpools = () => {
    if (ownedProcesses().length) throw new Error('owned processes have not exited');
    const texts = [];
    if (activeRun?.player?.rpt && fs.existsSync(activeRun.player.rpt)) texts.push(fs.readFileSync(activeRun.player.rpt, 'latin1'));
    if (activeRun?.logs?.server) texts.push(activeRun.logs.server.text());
    removePlayerSpools(texts);
  };
  const releaseRun = async () => {
    const ok = await cleanupSteps([
      [`unreadable folder ${ctx.unreadableRun || '(none)'}`, () => ctx.unreadableHandle?.remove()],
      ['player spools from run logs', removeRunSpools],
      [`server logs ${FIXED_SERVER}`, () => pruneServerLogs(FIXED_SERVER, startedAt)],
      [`telemetry junction ${FIXED_SERVER}`, () => unlinkTelemetryJunction(FIXED_SERVER)],
      [`private Mongo ${mongo?.directory || '(none)'}`, () => require('./lib/private-mongo').stopMongo(mongo)],
      [`missions ${paths?.missions || '(none)'}`, () => clearMissions(paths)],
      [`scratch ${scratchRoot}`, () => { if (ownedProcesses().length) throw new Error('owned processes have not exited'); fs.rmSync(scratchRoot, { recursive: true, force: true }); }],
    ], log);
    if (!ok) throw new Error('run cleanup failed; see individual errors');
  };
  const ownedProcesses = () => {
    const { armaProcesses } = require('./lib/arma');
    const profiles = activeRun?.ownProcesses() ?? [];
    const tagged = armaProcesses().filter(p => p.commandLine.split(/\s+/).some(arg => arg === `-lcRun=${ctx.runToken}` || arg === `-uksfTelemetryLaunch=${ctx.runToken}`));
    return [...new Map([...profiles, ...tagged].map(p => [p.pid, p])).values()];
  };
  let interrupting = false;
  const interrupt = async () => {
    if (interrupting) return;
    interrupting = true;
    log('interrupt received; cleaning up');
    const { killIdentity } = require('./lib/arma');
    await cleanupSteps([
      ['API stop', () => ctx.api?.stop()],
      ['owned processes', () => { for (const p of ownedProcesses()) if (!killIdentity(p)) throw new Error(`refused changed identity ${p.pid}`); }],
      ['owned process exit', () => waitForProcesses(ownedProcesses)],
      [`run files ${scratchRoot}`, releaseRun],
      ['dialog dismisser', () => dismisser.kill()],
      ['focus guard', () => ctx.focusGuard.stop()],
      ['GPU lock', release],
    ], log);
    process.exit(130);
  };
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  process.on('message', message => { if (message === 'interrupt') interrupt(); });
  try {
    paths = stage(vars.SERVER_PATH_DEV, vars.SERVER_PATH_PERF, path.join(vars.MISSIONS_PATH, 'UKSFTemplate.VR.pbo'), scratchRoot);
    Object.assign(vars, { SERVER_PATH_DEV: paths.server, SERVER_PATH_PROFILES: paths.profiles, SERVER_PATH_CONFIGS: paths.configs, SERVER_PATH_PERF: paths.perf, MISSIONS_PATH: paths.missions });
    mongo = await require('./lib/private-mongo').startMongo();
    log(`private Mongo directory ${mongo.directory}`);
    isolated = true;
    db('initialise');
    const databaseUri = mongo.uri.replace('/?', `/${databaseName}?`);
    opts.apiEnv = { ...apiEnv(paths), appSettings__connectionStrings__database: databaseUri, UKSF_VAR_SERVER_COMMAND_PASSWORD: commandPassword };
    if (opts.build) build(opts.apiDir, log);
    ctx.api = new Api({ apiDir: opts.apiDir, port: opts.apiPort, out, log, extraEnv: opts.apiEnv });
    if (names.some(name => SCENARIOS[name].scenario.sealProbe || SCENARIOS[name].scenario.captureSpec || SCENARIOS[name].scenario.tokenProbe || SCENARIOS[name].scenario.ownerCapture || SCENARIOS[name].scenario.unreadableRun)) {
      ctx.clientApiUrl = `http://127.0.0.1:${opts.apiPort}`;
      log(`player telemetry ${ctx.clientApiUrl}`);
    }
    for (const name of names) {
      const def = SCENARIOS[name];
      ctx.serverName = `LifecycleTest-${process.pid}-${Date.now().toString(36)}`;
      const key = `lc_${name.replace(/-/g, '_')}_${Date.now().toString(36)}`;
      const run = new Run(ctx, { name, persistenceKey: key, ...def.scenario });
      activeRun = run;
      log(`=== ${name}: ${def.description}`);
      let proxy = null;
      let unreadable = null;
      ctx.serverRecord = null;
      try {
        if (def.scenario.unreadableRun) {
          unreadable = require('./lib/unreadable').unreadableRun();
          ctx.unreadableRun = unreadable.folder;
          ctx.unreadableHandle = unreadable;
          log(`unreadable client run ${unreadable.folder}`);
        }
        ctx.serverRecord = db('insert-server', { uksf: ctx.uksfPath, modRoot: ctx.modRoot, port: ctx.gamePort, apiPort: ctx.serverApiPort, headlessClients: run.scenario.headlessClients, name: ctx.serverName });
        if (def.scenario.saveProxy) {
          const receiptFile = path.join(out, `${name}-receipt.log`);
          fs.rmSync(receiptFile, { force: true });
          const requestFile = path.join(out, `${name}-request.log`);
          fs.rmSync(requestFile, { force: true });
          ctx.uploadCaptureDir = path.join(scratchRoot, 'upload-capture');
          proxy = await startSaveProxy({ listen: saveProxyPort, target: `http://127.0.0.1:${opts.apiPort}`, mode: def.scenario.saveProxy, receiptFile, requestFile, captureDir: ctx.uploadCaptureDir });
          ctx.saveProxy = proxy;
          ctx.saveReceiptFile = receiptFile;
          ctx.saveRequestFile = requestFile;
          ctx.api.extraEnv.GameServers__ApiUrl = proxy.url;
          log(`save proxy ${proxy.url} mode ${def.scenario.saveProxy}`);
        }
        await ctx.api.start();
        await run.launch();
        await def.run(run, ctx);
      } catch (error) {
        run.check('scenario ran to completion', false, error.message);
      } finally {
        const profiles = ctx.vars.SERVER_PATH_PROFILES;
        let processesExited = false;
        const cleaned = await cleanupSteps([
          ['save proxy', () => { if (proxy) proxy.stop(); delete ctx.saveProxy; delete ctx.api.extraEnv.GameServers__ApiUrl; }],
          ['API restart', () => { if (!ctx.api.pid) return ctx.api.start(); }],
          ['run cleanup', () => run.cleanup()],
          ['owned process exit', async () => { await waitForProcesses(ownedProcesses); processesExited = true; }],
          [`unreadable folder ${unreadable?.folder || '(none)'}`, () => { if (unreadable) unreadable.remove(); delete ctx.unreadableRun; delete ctx.unreadableHandle; }],
          ['player spools from run logs', removeRunSpools],
          [`profiles ${profiles} matching ${ctx.serverName}`, () => { if (!processesExited) throw new Error('owned processes have not exited'); removeRunProfiles(profiles, ctx.serverName); }],
          [`server record ${ctx.serverRecord?.id || '(none)'}`, () => { if (ctx.serverRecord) db('delete-server', { id: ctx.serverRecord.id }); }],
          [`persistence ${key}`, () => { if (!opts.keepData) db('delete-persistence', { prefix: `uksf_persistence_key_${run.scenario.world}_${key}` }); }],
        ], log);
        if (!cleaned) run.check('cleanup completed', false, 'see cleanup errors');
      }
      for (const c of run.checks) log(`  ${c.pass ? 'PASS' : 'FAIL'} ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
      results.push({ name, pass: run.checks.length > 0 && run.checks.every(c => c.pass) });
      ctx.api.stop();
    }
  } finally {
    ctx.api?.stop();
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
    try { await releaseRun(); } finally {
      dismisser.kill();
      ctx.focusGuard.stop();
      release();
    }
  }
  log(`=== results (${out})`);
  for (const r of results) log(`  ${r.pass ? 'PASS' : 'FAIL'} ${r.name}`);
  process.exit(results.every(r => r.pass) ? 0 : 1);
})().catch(error => { console.error(error); process.exit(1); });
