const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gpulock-test-'));
process.env.ARMA_GPU_LOCK = path.join(base, 'arma-gpu.lock');
delete process.env.VC_LOCK_HELD;
const { acquire, LOCK } = require('./gpulock');

test.after(() => fs.rmSync(base, { recursive: true, force: true }));

function writeOldLock(pid) {
  fs.writeFileSync(LOCK, `other run pid ${pid} 2000-01-01T00:00:00.000Z\n`);
  const old = new Date(Date.now() - 3 * 3600e3);
  fs.utimesSync(LOCK, old, old);
}

function nextWaitMessage() {
  return new Promise(resolve => {
    const original = console.error;
    console.error = message => {
      console.error = original;
      resolve(String(message));
    };
  });
}

test('an old lock whose holder is still alive is kept', async (t) => {
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => holder.kill());
  writeOldLock(holder.pid);
  const waiting = nextWaitMessage();
  const acquiring = acquire('test', { handleSignals: false });
  const first = await Promise.race([waiting, acquiring.then(() => 'acquired')]);
  assert.match(first, new RegExp(`waiting for the GPU lock .*other run pid ${holder.pid} `));
  assert.match(fs.readFileSync(LOCK, 'utf8'), new RegExp(`other run pid ${holder.pid} `));
  holder.kill();
  fs.rmSync(LOCK);
  const release = await acquiring;
  assert.match(fs.readFileSync(LOCK, 'utf8'), new RegExp(`test pid ${process.pid} `));
  release();
  assert.equal(fs.existsSync(LOCK), false);
});

test('a fresh lock whose holder has exited is replaced', async () => {
  const holder = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise(resolve => holder.on('exit', resolve));
  fs.writeFileSync(LOCK, `other run pid ${holder.pid} ${new Date().toISOString()}\n`);
  const release = await acquire('test', { handleSignals: false });
  assert.match(fs.readFileSync(LOCK, 'utf8'), new RegExp(`test pid ${process.pid} `));
  release();
});

function spawnAcquirer(name) {
  const script = `
    const { acquire } = require(${JSON.stringify(path.join(__dirname, 'gpulock'))});
    acquire(${JSON.stringify(name)}, { handleSignals: false }).then(release => {
      console.log('acquired ' + Date.now());
      setTimeout(() => { console.log('released ' + Date.now()); release(); }, 700);
    });`;
  const env = { ...process.env, ARMA_GPU_LOCK: LOCK };
  delete env.VC_LOCK_HELD;
  const child = spawn(process.execPath, ['-e', script], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  return new Promise((resolve, reject) => child.on('exit', code => {
    if (code !== 0) return reject(new Error(`${name} exited with ${code}: ${output}`));
    const times = Object.fromEntries(output.trim().split('\n').map(line => line.split(' ')).map(([event, time]) => [event, Number(time)]));
    resolve({ name, pid: child.pid, ...times });
  }));
}

test('two waiters on a dead lock take it one at a time', async () => {
  const holder = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise(resolve => holder.on('exit', resolve));
  fs.writeFileSync(LOCK, `other run pid ${holder.pid} ${new Date().toISOString()}\n`);
  const seen = new Set();
  const poll = setInterval(() => {
    try { seen.add(fs.readFileSync(LOCK, 'utf8')); } catch {}
  }, 2);
  const [first, second] = (await Promise.all([spawnAcquirer('a'), spawnAcquirer('b')]))
    .sort((left, right) => left.acquired - right.acquired);
  clearInterval(poll);
  assert.ok(second.acquired >= first.released, `${second.name} acquired at ${second.acquired} before ${first.name} released at ${first.released}`);
  for (const content of seen) assert.equal(content.match(/ pid \d+ /g).length, 1, `lock named more than one pid: ${content}`);
  assert.ok([...seen].some(content => content.includes(` pid ${first.pid} `)), `lock never named ${first.name}`);
  assert.equal(fs.existsSync(LOCK), false);
});
