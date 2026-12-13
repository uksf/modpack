#!/usr/bin/env node
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync, spawn } = require('child_process');
const { acquire } = require('../client/gpulock');
const { startFocusGuard } = require('../lib/focus-guard');
const { settingsPath } = require('./lib/api');
const { buildMission, isRunning, killPid, armaProcesses } = require('./lib/arma');
const { stage } = require('./lib/scratch');
const { startReceipt } = require('./lib/receipt');

const USAGE = 'usage: node run-s11.js --api <api checkout> --uksf <@uksf build> [--port 2436] [--stub 5536] [--label fail-before]';

function parseArgs(argv) {
  const opts = { port: 2436, stub: 5536, apiPort: 7216, label: 's11' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--api') opts.apiDir = argv[++i];
    else if (a === '--uksf') opts.uksf = argv[++i];
    else if (a === '--port') opts.port = Number(argv[++i]);
    else if (a === '--stub') opts.stub = Number(argv[++i]);
    else if (a === '--api-port') opts.apiPort = Number(argv[++i]);
    else if (a === '--label') opts.label = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
  }
  return opts;
}

function db(settings, op, args = {}) {
  return JSON.parse(execFileSync('python', [path.join(__dirname, 'lib', 'db.py'), settings, op, JSON.stringify(args)], { encoding: 'utf8' }));
}

function config(mission) {
  return [
    'hostname = "S11";', 'password = "";', 'passwordAdmin = "brexit";', 'serverCommandPassword = "brexit";',
    'maxPlayers = 2;', 'verifySignatures = 0;', 'allowedFilePatching = 2;', 'BattlEye = 0;', 'persistent = 1;',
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

(async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.apiDir || !opts.uksf) { console.error(USAGE); process.exit(2); }
  if ([opts.port, opts.stub, opts.apiPort].includes(5510)) { console.error('refusing port 5510'); process.exit(2); }
  const busy = armaProcesses().filter(p => /arma3server_x64|-name=l5/i.test(`${p.name} ${p.commandLine}`));
  if (busy.length) { console.error(`arma already running ${busy.map(p => p.pid).join(',')}`); process.exit(3); }
  const out = path.resolve(opts.out || path.join(os.homedir(), '.agent-scratch', 'lifecycle-s11', `${opts.label}-${Date.now().toString(36)}`));
  fs.mkdirSync(out, { recursive: true });
  const settings = settingsPath(opts.apiDir);
  const vars = db(settings, 'vars', { keys: ['SERVER_PATH_DEV', 'SERVER_PATH_PERF', 'MISSIONS_PATH'] });
  const paths = stage(vars.SERVER_PATH_DEV, vars.SERVER_PATH_PERF, path.join(vars.MISSIONS_PATH, 'UKSFTemplate.VR.pbo'));
  const mods = db(settings, 'mods').map(mod => mod.name === '@uksf' ? path.resolve(opts.uksf) : mod.path);
  const mission = buildMission(paths.missions, {
    persistenceKey: `s11_${Date.now().toString(36)}`, s11: true, objects: 0, offset: 0, freeze: 0, serverFreeze: 0,
    legacyCopy: 0, vehicles: false, createOnce: true, roundTrip: false, stats: false, uavStats: false, uavLaser: false,
    captureFreeze: 0, player: false, headlessClients: 0, l5: '', sealProbe: false,
  });
  fs.writeFileSync(path.join(paths.configs, 's11.cfg'), config(mission.replace('.pbo', '')));
  const release = await acquire(`lifecycle s11 ${opts.label}`);
  const focusGuard = startFocusGuard({ token: opts.label, log: path.join(out, 'focus.log') });
  const stub = await startReceipt(opts.stub, path.join(out, 'stub.log'));
  const started = Date.now();
  const child = spawn(path.join(paths.server, 'arma3server_x64.exe'), [
    `-port=${opts.port}`, `-config=${path.join(paths.configs, 's11.cfg')}`, `-cfg=${paths.perf}`,
    `-profiles=${paths.profiles}`, '-name=l5', `-apiport=${opts.apiPort}`, `-apiUrl=${stub.url}`,
    `-mod=${mods.join(';')}`, '-world=empty', '-autoInit', '-filePatching', '-limitFPS=30',
    '-uksfTelemetryServer=s11', '-uksfTelemetrySlot=dedi', '-uksfTelemetryLaunch=s11', `-runToken=${opts.label}`,
  ], { cwd: paths.server, detached: true, stdio: 'ignore' });
  const pid = child.pid;
  focusGuard.track([pid]);
  child.unref();
  fs.writeFileSync(path.join(out, 'pid'), String(pid));
  console.log(`server ${pid} stub ${stub.url} mission ${mission} out ${out}`);
  const deadline = Date.now() + 240e3;
  let rpt = null;
  let text = '';
  try {
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 2000));
      rpt = newestRpt(paths.profiles, started) || newestRpt(path.join(paths.profiles, 'l5'), started) || newestRpt(paths.server, started);
      text = rpt && fs.existsSync(rpt) ? fs.readFileSync(rpt, 'latin1') : '';
      if (/\[LC-TEST\] DONE/.test(text) || /\[LC\] command #shutdown/.test(text)) break;
      if (pid && !isRunning(pid) && text) break;
    }
    if (rpt) fs.copyFileSync(rpt, path.join(out, 'server.rpt'));
    const lines = text.split(/\r?\n/).filter(line => line.includes('[LC-TEST]') || line.includes('[LC] event shutdown_stopping') || line.includes('[LC] closing budget') || line.includes('[LC] command #shutdown') || line.includes('[LC] event saveSkipped'));
    fs.writeFileSync(path.join(out, 'checks.txt'), lines.join('\n'));
    console.log(lines.join('\n'));
    console.log(`rpt ${rpt || 'none'} lines ${lines.length}`);
  } finally {
    if (pid && isRunning(pid)) { killPid(pid); console.log(`stopped ${pid}`); }
    stub.stop();
    focusGuard.stop();
    release();
  }
})().catch(error => { console.error(error); process.exit(1); });
