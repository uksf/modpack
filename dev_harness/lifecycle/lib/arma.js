const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');
const { packPbo } = require('./pack-pbo');
const { costCopies } = require('./cost-copies');
const { commandPassword } = require('./harness-config');
const { assertRunning } = require('./interrupt');
const { sleep } = require('./sleep');

const ARMA = process.env.ARMA || 'B:/Steam/steamapps/common/Arma 3';
const TEMPLATE = 'UKSFTemplate.VR.pbo';
const PLAYER_PROFILE = 'uksflifecycle';
function clientRpts() {
  if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set, so the Arma client RPT folder is unknown');
  return path.join(process.env.LOCALAPPDATA, 'Arma 3');
}
const MISSION_DIR = path.join(__dirname, '..', 'mission');
const templateRoots = new Map();
let processCache = { at: 0, list: [] };

function pause(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function sqfValue(value) {
  if (typeof value === 'string') return `"${value.replace(/"/g, '""')}"`;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return `[${value.map(sqfValue).join(',')}]`;
  if (value && typeof value === 'object') return sqfValue([value.seconds, value.infantry ?? 4, value.groups ?? 1, value.vehicles ?? 0, value.settle ?? 15, value.pairs ?? 0, !!value.truth, !!value.playerTest, !!value.frameModes, !!value.frameProfile, !!value.costCompare]);
  return String(value);
}

function playerSpawnMission(sqm) {
  for (const [from, to] of [['2990,5,2995', '14500,0.5,16700'], ['2992,5,2995', '14502,0.5,16700'], ['2994,5,2995', '14504,0.5,16700']]) {
    const original = `position[]={${from}}`;
    if (!sqm.includes(original)) throw new Error(`missing player spawn ${from}`);
    sqm = sqm.replace(original, `position[]={${to}}`);
  }
  return sqm;
}

function templateFiles(missionsPath) {
  const template = path.resolve(missionsPath, TEMPLATE);
  if (!templateRoots.has(template)) {
    const unpacked = fs.mkdtempSync(path.join(os.tmpdir(), 'lifecycle-mission-'));
    try {
      execFileSync('hemtt', ['utils', 'pbo', 'unpack', template, path.join(unpacked, 'm')], { stdio: 'ignore' });
    } catch (error) {
      fs.rmSync(unpacked, { recursive: true, force: true });
      throw error;
    }
    process.on('exit', () => fs.rmSync(unpacked, { recursive: true, force: true }));
    templateRoots.set(template, path.join(unpacked, 'm'));
  }
  return templateRoots.get(template);
}

function buildMission(missionsPath, scenario) {
  const root = templateFiles(missionsPath);
    const files = new Map();
    function readFiles(directory, prefix = '') {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (!prefix && ['properties.txt', '$PBOPREFIX$'].includes(entry.name)) continue;
        const name = prefix ? `${prefix}\\${entry.name}` : entry.name;
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) readFiles(file, name);
        else if (entry.isFile()) files.set(name, fs.readFileSync(file));
      }
    }
    readFiles(root);
    for (const hook of ['preInit', 'postInit']) {
      const file = `functions\\operation\\fn_${hook}.sqf`;
      if (!files.has(file)) files.set(file, Buffer.from('\n'));
    }
    const description = files.get('description.ext').toString('latin1')
      .replace(/persistenceKey\s*=\s*"[^"]*";/, `persistenceKey = "${scenario.persistenceKey}";`)
      .replace(/onLoadName\s*=\s*"[^"]*";/, 'onLoadName = "UKSF: Lifecycle Test";')
      .replace(/minPlayers\s*=\s*\d+;/, 'minPlayers = 1;')
      .replace(/respawnOnStart\s*=\s*-?\d+;/, `respawnOnStart = ${scenario.respawnOnStart ?? -1};`)
      .replace(/respawnDelay\s*=\s*\d+;/, scenario.respawnDelay == null ? '$&' : `respawnDelay = ${scenario.respawnDelay};`)
      .replace(/respawnTemplates\[\]\s*=\s*\{[^}]*\};/, scenario.respawnOnStart === 1 ? 'respawnTemplates[] = {};' : '$&') + '\r\nskipLobby = 1;\r\njoinUnassigned = 0;\r\n'
      + 'class Extended_PreInit_EventHandlers {\r\n    class lc_harness {\r\n        serverInit = "call compile preprocessFileLineNumbers \'lcPreInit.sqf\'";\r\n    };\r\n'
      + (scenario.openStress ? '    class lc_openprobe { init = "call compile preprocessFileLineNumbers \'openprobe.sqf\'"; };\r\n' : '') + '};\r\n';
    files.set('description.ext', Buffer.from(description, 'latin1'));
    if (scenario.captureStartOff) {
      const current = files.get('cba_settings.sqf')?.toString('latin1');
      if (current === undefined) throw new Error('template mission has no cba_settings.sqf to force capture off');
      files.set('cba_settings.sqf', Buffer.from(`${current}\r\nforce uksf_telemetry_enabled = false;\r\n`, 'latin1'));
    }
    const settings = Object.entries({ ...scenario, commandPassword }).map(([k, v]) => `lc_${k} = ${sqfValue(v)};`).join('\r\n');
    files.set('settings.sqf', Buffer.concat([Buffer.from(settings + '\r\n', 'latin1'), fs.readFileSync(path.join(MISSION_DIR, 'common.sqf'))]));
    for (const name of fs.readdirSync(MISSION_DIR)) {
      const file = path.join(MISSION_DIR, name);
      if (fs.statSync(file).isFile()) files.set(name, fs.readFileSync(file));
    }
    const sampler = fs.readFileSync(path.join(__dirname, '..', '..', 'telemetry', 'sampler-ring.sqf'), 'utf8')
      .replaceAll('uksf_dev_fnc_logLine', 'lc_fnc_samplerLogLine')
      .replaceAll('uksf_dev_fnc_postResult', 'lc_fnc_samplerPostResult');
    files.set('sampler-ring.sqf', Buffer.from(sampler));
    if (scenario.ownerCapture && scenario.ownerCapture.costCompare) {
      for (const [name, text] of Object.entries(costCopies())) {
        files.set(name, Buffer.from(text.replaceAll('\r\n', '\n').replaceAll('\n', '\r\n'), 'latin1'));
      }
    }
    if ((scenario.world || 'VR') === 'Altis') {
      files.set('mission.sqm', Buffer.from(playerSpawnMission(files.get('mission.sqm').toString('latin1')), 'latin1'));
    }
    const mission = `LifecycleTest-${crypto.randomUUID()}.${scenario.world || 'VR'}`;
    const target = path.join(missionsPath, `${mission}.pbo`);
    const pbo = packPbo([...files].map(([name, data]) => [name, data]));
    for (let attempt = 0; ; attempt++) {
      try { fs.writeFileSync(target, pbo, { flag: 'wx' }); break; } catch (error) {
        if (error.code !== 'EBUSY' || attempt >= 30) throw error;
        pause(200);
      }
    }
  return `${mission}.pbo`;
}

const isRunning = pid => {
  try { return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH'], { encoding: 'utf8' }).includes(` ${pid} `); } catch { return false; }
};
const killPid = pid => { try { execFileSync('taskkill', ['/F', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} };

function armaProcesses() {
  if (Date.now() - processCache.at < 50) return processCache.list;
  const script = "Get-CimInstance Win32_Process -Filter \"Name like 'arma3%'\" | Select-Object ProcessId,Name,CommandLine,CreationDate | ConvertTo-Json -Compress";
  const out = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
  const parsed = out ? JSON.parse(out) : [];
  processCache = { at: Date.now(), list: (Array.isArray(parsed) ? parsed : [parsed]).map(p => ({ pid: p.ProcessId, name: p.Name, commandLine: p.CommandLine || '', created: p.CreationDate })) };
  return processCache.list;
}

function killIdentity(process, listed = armaProcesses()) {
  const current = listed.find(item => item.pid === process.pid);
  if (!current || !current.created || current.created !== process.created || current.commandLine !== process.commandLine) return false;
  killPid(process.pid);
  processCache.at = 0;
  return true;
}

function findClientRpt(since, tag) {
  const folder = clientRpts();
  return fs.readdirSync(folder).filter(f => /^arma3_x64_.*\.rpt$/i.test(f)).map(f => path.join(folder, f))
    .filter(f => fs.statSync(f).mtimeMs >= since - 2000)
    .find(f => fs.readFileSync(f, 'latin1').slice(0, 12000).includes(tag));
}

class Player {
  constructor({ port, password, mods, log, runToken, focusGuard, apiUrl, readyTimeoutMs = 90e3, exitTimeoutMs = 30e3 }) {
    Object.assign(this, { port, password, mods, log, runToken, focusGuard, apiUrl, readyTimeoutMs, exitTimeoutMs });
    this.pid = 0;
    this.rpt = null;
  }

  ownedClients() {
    return armaProcesses().filter(p => p.commandLine.split(/\s+/).includes(`-lcRun=${this.runToken}`));
  }

  async launch() {
    assertRunning('launch the player client');
    const running = this.ownedClients();
    if (running.length) throw new Error(`previous player client still running: ${running.map(p => p.pid).join(', ')}`);
    if (!this.apiUrl) throw new Error('refusing to launch the player client without the isolated API URL');
    const argv = ['-window', '-noPause', '-noSound', '-noSplash', '-skipIntro', '-world=empty', `-name=${PLAYER_PROFILE}`,
      `-lcRun=${this.runToken}`, `-lcLaunch=${crypto.randomUUID()}`, '-connect=127.0.0.1', `-port=${this.port}`, `-password=${this.password}`, `-mod=${this.mods.join(';')}`, `-apiUrl=${this.apiUrl}`];
    const launchTag = argv.find(arg => arg.startsWith('-lcLaunch='));
    this.startedAt = Date.now();
    this.rpt = null;
    const child = spawn(path.join(ARMA, 'arma3_x64.exe'), argv, { cwd: ARMA, detached: true, stdio: 'ignore' });
    this.pid = child.pid;
    child.unref();
    if (this.focusGuard) this.focusGuard.track([this.pid]);
    this.log(`player client started (pid ${this.pid})`);
    const deadline = Date.now() + 90e3;
    while (Date.now() < deadline && !this.rpt) {
      await sleep(1000);
      this.rpt = findClientRpt(this.startedAt, launchTag);
    }
    if (!this.rpt || !this.pid) throw new Error('player client PID or RPT not found within 90 s');
    const text = fs.readFileSync(this.rpt, 'latin1');
    if (/SteamAPI initialization failed/.test(text)) {
      throw new Error('player client could not initialise SteamAPI: Steam must run non-elevated (see concepts/arma-test-client-needs-non-elevated-steam)');
    }
  }

  alive() { return this.pid && isRunning(this.pid); }

  async stop() {
    this.kill();
    const deadline = Date.now() + this.exitTimeoutMs;
    for (let running = this.ownedClients(); running.length; running = this.ownedClients()) {
      if (Date.now() >= deadline) throw new Error(`player client still running: ${running.map(p => p.pid).join(', ')}`);
      await sleep(200);
    }
  }

  async relaunch() {
    await this.stop();
    for (let attempt = 1; attempt <= 3; attempt++) {
      await this.launch();
      const connected = Date.now() + this.readyTimeoutMs;
      let ready = false;
      while (Date.now() < connected && this.alive()) {
        if (this.rpt && fs.existsSync(this.rpt) && /Connected to Steam servers|sessionID:/.test(fs.readFileSync(this.rpt, 'latin1'))) { ready = true; break; }
        await sleep(500);
      }
      if (ready) return;
      this.log(`player client not ready within ${this.readyTimeoutMs} ms (attempt ${attempt})`);
      await this.stop();
    }
    throw new Error('player client did not become ready three times');
  }

  screenshot(file) {
    const script = `Add-Type -AssemblyName System.Drawing; Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class W{[DllImport("user32.dll")]public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint f);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);public struct R{public int L,T,Rt,B;}}'; $h=(Get-Process -Id ${this.pid}).MainWindowHandle; $r=New-Object W+R; [W]::GetWindowRect($h,[ref]$r)|Out-Null; $i=New-Object System.Drawing.Bitmap ($r.Rt-$r.L),($r.B-$r.T); $g=[System.Drawing.Graphics]::FromImage($i); $dc=$g.GetHdc(); [W]::PrintWindow($h,$dc,2)|Out-Null; $g.ReleaseHdc($dc); $i.Save('${file.replace(/'/g, "''")}',[System.Drawing.Imaging.ImageFormat]::Jpeg)`;
    try { execFileSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'ignore' }); return file; } catch { return null; }
  }

  kill() {
    const owned = this.ownedClients();
    for (const process of owned) {
      if (killIdentity(process, owned)) this.log(`player client killed (pid ${process.pid})`);
    }
    this.pid = 0;
  }
}

module.exports = { ARMA, buildMission, playerSpawnMission, armaProcesses, isRunning, killIdentity, Player };
