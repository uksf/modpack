#!/usr/bin/env node
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync, spawn } = require('child_process');
const { acquire } = require('../client/gpulock');
const { startFocusGuard } = require('../lib/focus-guard');
const { settingsPath } = require('./lib/api');
const { buildMission, isRunning, killPid, armaProcesses, Player } = require('./lib/arma');
const { stage } = require('./lib/scratch');
const { startReceipt } = require('./lib/receipt');

const USAGE = 'usage: node run-f3-live.js --api <api checkout> --uksf <@uksf build> [--port 2444] [--lock] [--label live]';

function parseArgs(argv) {
  const opts = { port: 2444, stub: 5544, apiPort: 7224, label: 'live', lock: false, reconnect: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--api') opts.apiDir = argv[++i];
    else if (a === '--uksf') opts.uksf = argv[++i];
    else if (a === '--port') opts.port = Number(argv[++i]);
    else if (a === '--stub') opts.stub = Number(argv[++i]);
    else if (a === '--api-port') opts.apiPort = Number(argv[++i]);
    else if (a === '--label') opts.label = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--lock') opts.lock = true;
    else if (a === '--reconnect') opts.reconnect = true;
  }
  return opts;
}

function db(settings, op, args = {}) {
  return JSON.parse(execFileSync('python', [path.join(__dirname, 'lib', 'db.py'), settings, op, JSON.stringify(args)], { encoding: 'utf8' }));
}

function config(mission) {
  return [
    'hostname = "F3";', 'password = "";', 'passwordAdmin = "brexit";', 'serverCommandPassword = "brexit";',
    'maxPlayers = 8;', 'verifySignatures = 0;', 'allowedFilePatching = 2;', 'BattlEye = 0;', 'persistent = 1;',
    'headlessClients[] = {"127.0.0.1"};', 'localClient[] = {"127.0.0.1"};',
    'forcedDifficulty = "Custom";', 'class Missions {', '    class Mission {', `        template = "${mission}";`,
    '        difficulty = "Custom";', '    };', '};', '',
  ].join('\n');
}

function newestRpt(dir, since) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => /arma3server_x64_.*\.rpt$/i.test(f)).map(f => path.join(dir, f))
    .filter(f => fs.statSync(f).mtimeMs >= since - 2000).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0] || null;
}

function read(file) {
  return file && fs.existsSync(file) ? fs.readFileSync(file, 'latin1') : '';
}

(async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.apiDir || !opts.uksf) { console.error(USAGE); process.exit(2); }
  if ([opts.port, opts.stub, opts.apiPort].includes(5510)) { console.error('refusing port 5510'); process.exit(2); }
  const busy = armaProcesses().filter(p => /arma3server_x64|arma3_x64|-name=l5|-name=uksflifecycle|-name=Jarvis/i.test(`${p.name} ${p.commandLine}`));
  if (busy.length) { console.error(`arma already running ${busy.map(p => p.pid).join(',')}`); process.exit(3); }
  const out = path.resolve(opts.out || path.join(os.homedir(), '.agent-scratch', 'lifecycle-f3', `${opts.label}-${Date.now().toString(36)}`));
  fs.mkdirSync(out, { recursive: true });
  const settings = settingsPath(opts.apiDir);
  const vars = db(settings, 'vars', { keys: ['SERVER_PATH_DEV', 'SERVER_PATH_PERF', 'MISSIONS_PATH'] });
  const paths = stage(vars.SERVER_PATH_DEV, vars.SERVER_PATH_PERF, path.join(vars.MISSIONS_PATH, 'UKSFTemplate.VR.pbo'));
  const mods = db(settings, 'mods').map(mod => mod.name === '@uksf' ? path.resolve(opts.uksf) : mod.path);
  const mission = buildMission(paths.missions, {
    persistenceKey: `f3live_${Date.now().toString(36)}`, f3live: true, f3lock: opts.lock, f3reconnect: opts.reconnect, objects: 0, offset: 0, freeze: 0, serverFreeze: 0,
    legacyCopy: 0, vehicles: false, createOnce: true, roundTrip: false, stats: false, uavStats: false, uavLaser: false,
    captureFreeze: 0, player: true, headlessClients: opts.lock ? 0 : 1, l5: '', sealProbe: false, respawnOnStart: 1, respawnDelay: opts.lock ? 1000000 : 1,
  });
  fs.writeFileSync(path.join(paths.configs, 'f3live.cfg'), config(mission.replace('.pbo', '')));
  const release = await acquire(`lifecycle f3 live ${opts.label}`);
  const focusGuard = startFocusGuard({ token: opts.label, log: path.join(out, 'focus.log') });
  const stub = await startReceipt(opts.stub, path.join(out, 'stub.log'));
  const started = Date.now();
  const server = spawn(path.join(paths.server, 'arma3server_x64.exe'), [
    `-port=${opts.port}`, `-config=${path.join(paths.configs, 'f3live.cfg')}`, `-cfg=${paths.perf}`,
    `-profiles=${paths.profiles}`, '-name=l5', `-apiport=${opts.apiPort}`, `-apiUrl=${stub.url}`,
    `-mod=${mods.join(';')}`, '-world=empty', '-autoInit', '-filePatching', '-limitFPS=30',
    '-uksfTelemetryServer=f3', '-uksfTelemetrySlot=dedi', '-uksfTelemetryLaunch=f3',
  ], { cwd: paths.server, detached: true, stdio: 'ignore' });
  const pids = [server.pid];
  server.unref();
  console.log(`server ${server.pid} stub ${stub.url} mission ${mission} out ${out}`);
  let hc = null;
  let player = null;
  try {
    const readyAt = Date.now() + 120e3;
    let text = '';
    while (Date.now() < readyAt) {
      await new Promise(r => setTimeout(r, 2000));
      text = read(newestRpt(paths.profiles, started));
      if (/\[LC-TEST\] h1-admission-closed|\[LC-TEST\] h1-lock-set/.test(text)) break;
    }
    if (!opts.lock) {
      const hcProfiles = path.join(paths.profiles, 'LifecycleOpenJarvis');
      fs.mkdirSync(hcProfiles, { recursive: true });
      hc = spawn(path.join(paths.server, 'arma3server_x64.exe'), [
        '-client', `-connect=127.0.0.1:${opts.port}`, '-localhost=127.0.0.1', `-profiles=${hcProfiles}`, '-name=hc1',
        `-apiport=${opts.apiPort + 2}`, `-apiUrl=${stub.url}`, `-mod=${mods.join(';')}`, '-filePatching', '-limitFPS=30',
        '-uksfTelemetryServer=f3', '-uksfTelemetrySlot=hc-0', '-uksfTelemetryLaunch=f3',
      ], { cwd: paths.server, detached: true, stdio: 'ignore' });
      pids.push(hc.pid);
      hc.unref();
      console.log(`hc ${hc.pid}`);
    }
    player = new Player({ port: opts.port, password: '', mods, log: message => console.log(message), runToken: opts.label, focusGuard, apiUrl: stub.url });
    await player.launch();
    pids.push(player.pid);
    console.log(`player ${player.pid} rpt ${player.rpt}`);
    if (opts.reconnect) {
      const pendingDeadline = Date.now() + 240e3;
      while (Date.now() < pendingDeadline && !/\[LC-TEST\] reconnect-first \[/.test(read(newestRpt(paths.profiles, started)))) {
        await new Promise(r => setTimeout(r, 1000));
      }
      if (!/\[LC-TEST\] reconnect-first \[/.test(read(newestRpt(paths.profiles, started)))) throw new Error('first pending player not observed');
      await player.relaunch();
      pids.push(player.pid);
    }
    const deadline = Date.now() + (opts.lock ? 180e3 : 420e3);
    let rpt = null;
    let reason = 'deadline';
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 2000));
      rpt = newestRpt(paths.profiles, started);
      text = read(rpt);
      if (/\[LC-TEST\] DONE/.test(text)) { reason = 'done'; break; }
      if (/\[LC\] command #shutdown/.test(text)) { reason = 'shutdown'; break; }
      if (!isRunning(server.pid)) { reason = 'server-exited'; break; }
    }
    console.log(`wait ended: ${reason}`);
    if (rpt) fs.copyFileSync(rpt, path.join(out, 'server.rpt'));
    if (player.rpt && fs.existsSync(player.rpt)) fs.copyFileSync(player.rpt, path.join(out, 'client.rpt'));
    const hcRpt = newestRpt(path.join(paths.profiles, 'LifecycleOpenJarvis'), started);
    if (hcRpt) fs.copyFileSync(hcRpt, path.join(out, 'hc.rpt'));
    const interesting = line => /\[LC-TEST\]|\[LC\] play |\[LC\] event |\[LC\] command #shutdown|\[UKSF telemetry\] producer|\[UKSF telemetry\] seal /.test(line);
    const lines = [text, read(player.rpt), read(hcRpt)].join('\n').split(/\r?\n/).filter(interesting);
    fs.writeFileSync(path.join(out, 'checks.txt'), lines.join('\n'));
    console.log(lines.join('\n'));
    console.log(`rpt ${rpt || 'none'} lines ${lines.length}`);
    if (opts.reconnect && !/\[LC-TEST\] reconnect-pending true/.test(text)) throw new Error('reconnected player was not pending on a new owner');
  } finally {
    for (const pid of pids) if (pid && isRunning(pid)) { killPid(pid); console.log(`stopped ${pid}`); }
    if (player) player.kill();
    stub.stop();
    focusGuard.stop();
    release();
  }
})().catch(error => { console.error(error); process.exit(1); });
