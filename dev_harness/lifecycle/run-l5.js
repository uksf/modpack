#!/usr/bin/env node
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync, spawn } = require('child_process');
const { acquire } = require('../client/gpulock');
const { settingsPath } = require('./lib/api');
const { buildMission, isRunning, killPid } = require('./lib/arma');
const { stage } = require('./lib/scratch');
const { startReceipt } = require('./lib/receipt');

const USAGE = 'usage: node run-l5.js --api <api checkout> --uksf <@uksf build> --mode handover|cap [--port 2424] [--stub 5524]';

function parseArgs(argv) {
  const opts = { port: 2424, stub: 5524, apiPort: 7204 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--api') opts.apiDir = argv[++i];
    else if (a === '--uksf') opts.uksf = argv[++i];
    else if (a === '--mode') opts.mode = argv[++i];
    else if (a === '--port') opts.port = Number(argv[++i]);
    else if (a === '--stub') opts.stub = Number(argv[++i]);
    else if (a === '--api-port') opts.apiPort = Number(argv[++i]);
    else if (a === '--out') opts.out = argv[++i];
  }
  return opts;
}

function db(settings, op, args = {}) {
  return JSON.parse(execFileSync('python', [path.join(__dirname, 'lib', 'db.py'), settings, op, JSON.stringify(args)], { encoding: 'utf8' }));
}

function config(mission) {
  return [
    'hostname = "L5";', 'password = "";', 'passwordAdmin = "brexit";', 'serverCommandPassword = "brexit";',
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

function findRpt(paths, since) {
  return newestRpt(paths.profiles, since) || newestRpt(path.join(paths.profiles, 'l5'), since) || newestRpt(paths.server, since);
}

(async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.apiDir || !opts.uksf || !['handover', 'cap'].includes(opts.mode)) { console.error(USAGE); process.exit(2); }
  if ([opts.port, opts.stub, opts.apiPort].includes(5510)) { console.error('refusing port 5510'); process.exit(2); }
  const out = path.resolve(opts.out || path.join(os.homedir(), '.agent-scratch', 'lifecycle-l5', `${opts.mode}-${Date.now().toString(36)}`));
  fs.mkdirSync(out, { recursive: true });
  const settings = settingsPath(opts.apiDir);
  const vars = db(settings, 'vars', { keys: ['SERVER_PATH_DEV', 'SERVER_PATH_PERF', 'MISSIONS_PATH'] });
  const paths = stage(vars.SERVER_PATH_DEV, vars.SERVER_PATH_PERF, path.join(vars.MISSIONS_PATH, 'UKSFTemplate.VR.pbo'));
  const mods = db(settings, 'mods').map(mod => mod.name === '@uksf' ? path.resolve(opts.uksf) : mod.path);
  const mission = buildMission(paths.missions, { persistenceKey: `l5_${opts.mode}_${Date.now().toString(36)}`, l5: opts.mode, objects: 1, player: false, headlessClients: 0 });
  fs.writeFileSync(path.join(paths.configs, 'l5.cfg'), config(mission.replace('.pbo', '')));
  const release = await acquire(`lifecycle l5 ${opts.mode}`);
  const stub = await startReceipt(opts.stub, path.join(out, 'stub.log'));
  const started = Date.now();
  const child = spawn(path.join(paths.server, 'arma3server_x64.exe'), [
    `-port=${opts.port}`, `-config=${path.join(paths.configs, 'l5.cfg')}`, `-cfg=${paths.perf}`,
    `-profiles=${paths.profiles}`, '-name=l5', `-apiport=${opts.apiPort}`, `-apiUrl=${stub.url}`,
    `-mod=${mods.join(';')}`, '-world=empty', '-autoInit', '-filePatching', '-limitFPS=30',
  ], { cwd: paths.server, detached: true, stdio: 'ignore' });
  const pid = child.pid;
  child.unref();
  fs.writeFileSync(path.join(out, 'pid'), String(pid));
  console.log(`server ${pid} stub ${stub.url} mission ${mission}`);
  const deadline = Date.now() + (opts.mode === 'cap' ? 240e3 : 150e3);
  let rpt = null;
  let text = '';
  try {
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 2000));
      rpt = findRpt(paths, started);
      text = rpt && fs.existsSync(rpt) ? fs.readFileSync(rpt, 'latin1') : '';
      const saves = (text.match(/API persistence save:/g) || []).length;
      const done = /\[LC-L5\] done/.test(text) || /command #shutdown/.test(text) || /Server shutdown/.test(text);
      const cap = /publishing nothing|Shutdown save outcome: partial/.test(text);
      if (opts.mode === 'handover' && (done || saves >= 2)) break;
      if (opts.mode === 'cap' && (cap || done)) break;
      if (pid && !isRunning(pid) && text) break;
    }
    if (rpt) fs.copyFileSync(rpt, path.join(out, 'server.rpt'));
    const saves = (text.match(/API persistence save:/g) || []).length;
    const result = {
      mode: opts.mode, uksf: opts.uksf, pid, rpt, saves,
      partial: /Shutdown save outcome: partial/.test(text),
      nothing: /publishing nothing/.test(text),
      during: /shutdown during capture/.test(text),
      done: (text.match(/\[LC-L5\] done[^\n]*/ ) || [])[0] || '',
    };
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } finally {
    if (pid && isRunning(pid)) { killPid(pid); console.log(`stopped ${pid}`); }
    stub.stop();
    release();
  }
})().catch(error => { console.error(error); process.exit(1); });
