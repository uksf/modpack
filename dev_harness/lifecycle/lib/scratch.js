const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { createHash } = require('crypto');

const JUNCTION = ['Addons', 'AoW', 'Argo', 'Contact', 'Curator', 'Dll', 'Dta', 'Enoch', 'Expansion', 'Heli', 'Jets', 'Kart', 'Keys', 'Mark', 'Orange', 'Tacops', 'Tank', '_CommonRedist'];
const COPY = ['arma3server_x64.exe', 'OpenAL32.dll', 'steam_api.dll', 'steam_api64.dll', 'steam_appid.txt', 'steamclient.dll', 'steamclient64.dll', 'msvcr100.dll', 'tier0_s.dll', 'tier0_s64.dll', 'vstdlib_s.dll', 'vstdlib_s64.dll'];
const FIXED_SERVER = process.env.UKSF_LIFECYCLE_SERVER || path.join(os.homedir(), '.local', 'state', 'uksf-lifecycle-harness', 'server');

function refuse(target) {
  const resolved = path.resolve(target);
  if (/^[fF]:[\\/]/.test(resolved) || resolved.toLowerCase().includes('\\website\\')) {
    throw new Error(`refusing to write ${resolved}`);
  }
}

function link(source, target) {
  refuse(target);
  if (fs.existsSync(target)) return;
  execFileSync('cmd', ['/c', 'mklink', '/J', target, source], { stdio: 'ignore' });
}

function relink(source, target) {
  refuse(target);
  let existing = null;
  try { existing = fs.lstatSync(target); } catch {}
  if (existing && !existing.isSymbolicLink()) throw new Error(`refusing to replace ${target}: it is not a junction`);
  if (existing) fs.unlinkSync(target);
  fs.symlinkSync(source, target, 'junction');
}

function refresh(source, target) {
  if (!fs.existsSync(source)) return;
  if (fs.existsSync(target)) {
    const sourceSize = fs.statSync(source).size;
    const targetSize = fs.statSync(target).size;
    if (sourceSize === targetSize) {
      const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      if (hash(source) === hash(target)) return;
    }
  }
  fs.copyFileSync(source, target);
}

function stage(sourceServer, perfFile, templatePbo, root) {
  const ROOT = root || fs.mkdtempSync(path.join(os.tmpdir(), 'lifecycle-'));
  const server = FIXED_SERVER;
  const missions = path.join(server, 'MPMissions');
  refuse(ROOT);
  refuse(server);
  fs.mkdirSync(missions, { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'profiles'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'configs'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'uksf_telemetry'), { recursive: true });
  fs.mkdirSync(path.join(server, 'userconfig'), { recursive: true });
  for (const name of JUNCTION) {
    const source = path.join(sourceServer, name);
    if (fs.existsSync(source)) link(source, path.join(server, name));
  }
  relink(path.join(ROOT, 'uksf_telemetry'), path.join(server, 'uksf_telemetry'));
  for (const name of COPY) {
    const source = path.join(sourceServer, name);
    const target = path.join(server, name);
    refresh(source, target);
  }
  const settings = path.join(sourceServer, 'userconfig', 'cba_settings.sqf');
  const settingsTarget = path.join(server, 'userconfig', 'cba_settings.sqf');
  refresh(settings, settingsTarget);
  const perf = path.join(ROOT, 'perf.cfg');
  if (perfFile && fs.existsSync(perfFile) && !fs.existsSync(perf)) fs.copyFileSync(perfFile, perf);
  if (!fs.existsSync(perf)) fs.writeFileSync(perf, 'MaxMsgSend=128;\n');
  const template = path.join(missions, 'UKSFTemplate.VR.pbo');
  if (fs.existsSync(templatePbo)) fs.copyFileSync(templatePbo, template);
  return {
    root: ROOT,
    server,
    missions,
    missionsBefore: fs.readdirSync(missions),
    profiles: path.join(ROOT, 'profiles'),
    configs: path.join(ROOT, 'configs'),
    perf,
  };
}

function clearMissions(paths) {
  if (!paths) return;
  for (const name of fs.readdirSync(paths.missions)) {
    if (!paths.missionsBefore.includes(name)) fs.rmSync(path.join(paths.missions, name), { recursive: true, force: true });
  }
}

function apiEnv(paths) {
  return {
    UKSF_VAR_SERVER_PATH_DEV: paths.server,
    UKSF_VAR_MISSIONS_PATH: paths.missions,
    UKSF_VAR_SERVER_PATH_PROFILES: paths.profiles,
    UKSF_VAR_SERVER_PATH_CONFIGS: paths.configs,
    UKSF_VAR_SERVER_PATH_PERF: paths.perf,
    Telemetry__StorageRoot: path.join(paths.root, 'telemetry-archive'),
    Telemetry__StateRoot: path.join(paths.root, 'telemetry-state'),
  };
}

module.exports = { stage, clearMissions, apiEnv, refuse, FIXED_SERVER };
