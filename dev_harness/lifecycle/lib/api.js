const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFile, execFileSync, spawn } = require('child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);

const CLAIM = {
  email: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress',
  sid: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/sid',
  role: 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
};
const ROLES = ['MEMBER', 'CONFIRMED', 'ADMIN', 'SUPERADMIN', 'COMMAND', 'NCO', 'SERVERS'];
const { sleep } = require('./sleep');
const { assertRunning, signal } = require('./interrupt');
const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function settingsPath(apiDir) {
  return process.env.LIFECYCLE_API_SETTINGS || path.join(apiDir, 'UKSF.Api', 'appsettings.Development.json');
}

function settingsEnv(value, prefix = '') {
  return Object.entries(value).reduce((result, [key, item]) => {
    const name = prefix ? `${prefix}__${key}` : key;
    if (item !== null && typeof item === 'object') Object.assign(result, settingsEnv(item, name));
    else if (item !== null) result[name] = String(item);
    return result;
  }, {});
}

function mintToken(apiDir) {
  const key = JSON.parse(fs.readFileSync(settingsPath(apiDir), 'utf8')).appSettings.secrets.tokenKey;
  const now = Math.floor(Date.now() / 1000);
  const payload = { [CLAIM.email]: 'lifecycle-harness@localhost', [CLAIM.sid]: '6a0000000000000000000001', [CLAIM.role]: ROLES,
    iss: 'uksf-issuer', aud: 'uksf-audience', nbf: now - 60, exp: now + 6 * 3600 };
  const unsigned = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
  return `${unsigned}.${crypto.createHmac('sha256', key).update(unsigned).digest('base64url')}`;
}

async function processIdentity(pid, abortSignal) {
  const script = `Get-CimInstance Win32_Process -Filter 'ProcessId = ${Number(pid)}' | Select-Object ProcessId,CreationDate,CommandLine | ConvertTo-Json -Compress`;
  const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', signal: abortSignal });
  return stdout.trim() ? JSON.parse(stdout) : null;
}

function requestSignal(timeout) {
  const active = signal();
  return active ? AbortSignal.any([active, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
}

function binDir(apiDir) {
  const debug = path.join(apiDir, 'UKSF.Api', 'bin', 'Debug');
  const project = path.join(apiDir, 'UKSF.Api', 'UKSF.Api.csproj');
  const framework = fs.readFileSync(project, 'utf8').match(/<TargetFramework>\s*([^<]+?)\s*<\/TargetFramework>/)?.[1];
  if (!framework) throw new Error(`no TargetFramework in ${project}`);
  const bin = path.join(debug, framework);
  if (!fs.existsSync(path.join(bin, 'UKSF.Api.dll'))) throw new Error(`no UKSF.Api.dll for ${framework} under ${debug}`);
  return bin;
}

function build(apiDir, log) {
  log(`building API in ${apiDir}`);
  execFileSync('dotnet', ['build', path.join(apiDir, 'UKSF.Api', 'UKSF.Api.csproj'), '-c', 'Debug', '-v', 'q', '-nologo'], { stdio: 'ignore' });
}

class Api {
  constructor({ apiDir, port, out, log, extraEnv, identityLookup = processIdentity, spawnApi = spawn }) {
    Object.assign(this, { apiDir, port, out, log, extraEnv: extraEnv || {}, identityLookup, spawnApi });
    this.url = `http://127.0.0.1:${port}`;
    this.token = mintToken(apiDir);
    this.pid = 0;
    this.starts = 0;
  }

  async start() {
    assertRunning('start the API');
    const bin = binDir(this.apiDir);
    const logFile = path.join(this.out, `api-${this.port}-${++this.starts}.log`);
    const output = fs.openSync(logFile, 'a');
    const settings = JSON.parse(fs.readFileSync(settingsPath(this.apiDir), 'utf8'));
    settings.appSettings = { ...settings.appSettings, apiUrl: this.url };
    const env = { ...process.env, ...settingsEnv(settings), ASPNETCORE_ENVIRONMENT: 'Development', Kestrel__Endpoints__Http__Url: this.url, ...this.extraEnv };
    const child = this.spawnApi('dotnet', [path.join(bin, 'UKSF.Api.dll')], { cwd: bin, env, stdio: ['ignore', output, output], detached: false });
    fs.closeSync(output);
    this.child = child;
    this.childExit = new Promise(resolve => { child.once('exit', resolve); child.once('error', resolve); });
    this.pid = child.pid;
    this.identity = null;
    for (let attempt = 0; attempt < 10 && !this.identity; attempt++) {
      this.identity = await this.identityLookup(this.pid, signal());
      if (!this.identity) await sleep(500);
    }
    if (!this.identity || !this.identity.CreationDate || !this.identity.CommandLine.includes(path.join(bin, 'UKSF.Api.dll'))) throw new Error(`API process ${this.pid} identity was not available`);
    const deadline = Date.now() + 180e3;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`API exited during startup (code ${child.exitCode}), see ${logFile}`);
      try {
        const res = await fetch(`${this.url}/gameservers`, { signal: requestSignal(3000) });
        if (res.status === 401 || res.ok) { this.log(`API listening on ${this.url} (pid ${this.pid})`); return; }
      } catch {}
      await sleep(1000);
    }
    throw new Error(`API did not listen on ${this.url} within 180 s, see ${logFile}`);
  }

  async stop() {
    const child = this.child;
    if (!child) return;
    if (child.exitCode === null && child.signalCode === null) {
      if (!child.kill()) throw new Error(`API ${this.pid} could not be stopped`);
    }
    await this.childExit;
    this.log(`API ${this.port} stopped (pid ${this.pid})`);
    this.pid = 0;
    this.child = null;
    this.childExit = null;
  }

  async request(method, route, body) {
    assertRunning(`${method} ${route}`);
    const res = await fetch(`${this.url}${route}`, {
      method, headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: requestSignal(30e3),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text.replace(/[\u0000-\u001f]/g, ' ')); } catch {}
    return { status: res.status, json, text };
  }

  async server(name) {
    const res = await this.request('GET', '/gameservers');
    if (res.status !== 200) throw new Error(`GET /gameservers returned ${res.status}`);
    return res.json.servers.find(s => s.name === name);
  }

  async lifecycle(name) {
    const res = await this.request('GET', '/gameservers/lifecycle');
    if (res.status !== 200) throw new Error(`GET /gameservers/lifecycle returned ${res.status}: ${res.text}`);
    return (res.json || []).find(server => server.name === name) || null;
  }
}

module.exports = { Api, build, settingsPath, settingsEnv, binDir };
