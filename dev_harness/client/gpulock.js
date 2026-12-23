const fs = require('fs'), path = require('path'), os = require('os');
const LOCK = process.env.ARMA_GPU_LOCK || path.join(os.homedir(), '.agent-scratch', 'arma-gpu.lock');

const readLock = () => { try { return fs.readFileSync(LOCK, 'utf8'); } catch { return null; } };

const holderAlive = (content) => {
    const pid = Number(content.match(/ pid (\d+) /)?.[1]);
    if (!pid) return false;
    try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

const reclaimDeadLock = () => {
    const seen = readLock();
    if (seen === null || holderAlive(seen)) return;
    if (readLock() === seen) fs.rmSync(LOCK, { force: true });
};

const waitForRemoval = () => new Promise((resolve) => {
    const done = () => { clearTimeout(timer); watcher.close(); resolve(); };
    const watcher = fs.watch(path.dirname(LOCK), (_, f) => { if (f === path.basename(LOCK) && !fs.existsSync(LOCK)) done(); });
    const timer = setTimeout(done, 30e3);
});

async function acquire(owner, { handleSignals = true } = {}) {
    if (process.env.VC_LOCK_HELD) return () => {};
    fs.mkdirSync(path.dirname(LOCK), { recursive: true });
    const mine = ` pid ${process.pid} `;
    for (;;) {
        try { reclaimDeadLock(); } catch {}
        try {
            fs.writeFileSync(LOCK, `${owner}${mine}${new Date().toISOString()}\n`, { flag: 'wx' });
        } catch (e) {
            if (e.code !== 'EEXIST') throw e;
        }
        const holder = readLock();
        if (holder?.includes(mine)) break;
        if (holder === null || !holderAlive(holder)) continue;
        console.error(`waiting for the GPU lock ${LOCK}: ${holder.trim().slice(0, 200)}`);
        await waitForRemoval();
    }
    const release = () => {
        if (readLock()?.includes(mine)) try { fs.rmSync(LOCK); } catch {}
    };
    process.on('exit', release);
    if (handleSignals) for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { release(); process.exit(130); });
    return release;
}

module.exports = { acquire, LOCK };
