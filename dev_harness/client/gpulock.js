const fs = require('fs'), path = require('path'), os = require('os');
const LOCK = process.env.ARMA_GPU_LOCK || path.join(os.homedir(), '.agent-scratch', 'arma-gpu.lock');

const holderAlive = () => {
    const pid = Number(fs.readFileSync(LOCK, 'utf8').match(/ pid (\d+) /)?.[1]);
    if (!pid) return false;
    try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

const waitForRemoval = () => new Promise((resolve) => {
    const done = () => { clearTimeout(timer); watcher.close(); resolve(); };
    const watcher = fs.watch(path.dirname(LOCK), (_, f) => { if (f === path.basename(LOCK) && !fs.existsSync(LOCK)) done(); });
    const timer = setTimeout(done, 30e3);
});

async function acquire(owner, { handleSignals = true } = {}) {
    if (process.env.VC_LOCK_HELD) return () => {};
    fs.mkdirSync(path.dirname(LOCK), { recursive: true });
    for (;;) {
        try {
            if (!holderAlive()) fs.rmSync(LOCK, { force: true });
        } catch {}
        try {
            fs.writeFileSync(LOCK, `${owner} pid ${process.pid} ${new Date().toISOString()}\n`, { flag: 'wx' });
            break;
        } catch (e) {
            if (e.code !== 'EEXIST') throw e;
        }
        let holder = '';
        try { holder = fs.readFileSync(LOCK, 'utf8').trim().slice(0, 200); } catch {}
        console.error(`waiting for the GPU lock ${LOCK}: ${holder}`);
        await waitForRemoval();
    }
    const release = () => {
        try { if (fs.readFileSync(LOCK, 'utf8').includes(` pid ${process.pid} `)) fs.rmSync(LOCK); } catch {}
    };
    process.on('exit', release);
    if (handleSignals) for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { release(); process.exit(130); });
    return release;
}

module.exports = { acquire, LOCK };
