const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { acquire } = require('../client/gpulock');

const root = path.resolve(__dirname, '..', '..');
const probe = path.join(__dirname, 'mission', 'l1l8.sqf');
const oldProbe = path.join(__dirname, 'mission', 'old-shutdown.sqf');
const out = path.join(process.env.USERPROFILE || process.env.HOME, '.agent-scratch', 'lifecycle-l1l8');
fs.mkdirSync(out, { recursive: true });
const log = msg => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    fs.appendFileSync(path.join(out, 'runner.log'), line + '\n');
};

const armaUp = () => {
    try {
        const text = execFileSync('powershell', ['-NoProfile', '-Command', '@(Get-Process arma3server_x64,arma3_x64 -ErrorAction SilentlyContinue).Count'], { encoding: 'utf8' });
        return Number(text.trim()) > 0;
    } catch {
        return true;
    }
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitClear() {
    for (let i = 0; i < 180; i++) {
        if (!armaUp()) return;
        log(`arma still running, wait ${i}`);
        await sleep(15000);
    }
    throw new Error('arma still running after 45 min');
}

function submit(sqf, modpack, label) {
    log(`submit ${label} ${modpack}`);
    const env = { ...process.env, UKSF_MODPACK_DEV: modpack };
    const child = spawn('node', ['D:/Arma/modpack/dev_harness/submit.js', sqf, 'dev', '180'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    return new Promise((resolve, reject) => {
        let text = '';
        child.stdout.on('data', d => { text += d; process.stdout.write(d); });
        child.stderr.on('data', d => { text += d; process.stderr.write(d); });
        child.on('close', () => {
            fs.writeFileSync(path.join(out, `${label}-submit.txt`), text);
            const jsonStart = text.indexOf('{');
            let id = '';
            if (jsonStart >= 0) {
                try {
                    const body = JSON.parse(text.slice(jsonStart));
                    id = body.id || body.runId || (body.run && body.run.id) || '';
                } catch {}
            }
            if (!id) {
                const match = text.match(/[0-9a-f]{24}/);
                id = match ? match[0] : '';
            }
            if (!id) reject(new Error(`no run id for ${label}: ${text.slice(0, 500)}`));
            else resolve(id);
        });
    });
}

function apiUp() {
    try {
        execFileSync('node', ['-e', 'require("http").get("http://127.0.0.1:5500/accounts",r=>{process.exit(r.statusCode?0:1)}).on("error",()=>process.exit(1))'], { stdio: 'ignore', timeout: 4000 });
        return true;
    } catch {
        return false;
    }
}

async function ensureApi() {
    if (apiUp()) {
        log('API already listening');
        return null;
    }
    log('starting API on 5500');
    const child = spawn('dotnet', ['run', '--project', 'UKSF.Api/UKSF.Api.csproj'], {
        cwd: 'E:/Workspace/uksf/api', detached: true, stdio: 'ignore', windowsHide: true
    });
    child.unref();
    for (let i = 0; i < 90; i++) {
        await sleep(2000);
        if (apiUp()) {
            log('API up');
            return child.pid;
        }
    }
    throw new Error('API did not listen on 5500');
}

function poll(id, label) {
    log(`poll ${label} ${id}`);
    const dest = path.join(out, `${label}.json`);
    execFileSync('node', ['D:/Arma/modpack/dev_harness/poll.js', id, dest], { stdio: 'inherit', timeout: 300000 });
    return dest;
}

(async () => {
    const release = await acquire('lifecycle-addon l1l8');
    try {
        await waitClear();
        await ensureApi();
        const before = await submit(probe, 'D:/Arma/modpack/.hemttout/dev', 'fail-before');
        poll(before, 'fail-before');
        const after = await submit(probe, path.join(root, '.hemttout', 'build'), 'pass-after');
        poll(after, 'pass-after');
        const old = await submit(oldProbe, 'D:/Arma/modpack/.hemttout/dev', 'old-shutdown');
        try { poll(old, 'old-shutdown'); } catch (error) { log(`old-shutdown poll: ${error.message}`); }
        log('done');
    } finally {
        release();
    }
})().catch(error => { log(`FAIL ${error.stack || error.message}`); process.exit(1); });
