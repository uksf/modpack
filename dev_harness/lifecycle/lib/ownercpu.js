const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');

function cpu(pid) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    execFile('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).CPU | ConvertTo-Json -Compress`], { encoding: 'utf8' }, (error, stdout) => {
      if (error) return reject(error);
      const seconds = JSON.parse(stdout);
      if (typeof seconds !== 'number') return reject(new Error(`CPU unavailable for pid ${pid}`));
      resolve({ seconds, sampledAt: new Date().toISOString(), queryMs: Date.now() - started });
    });
  });
}

async function measureCpu(run, ctx) {
  const processes = run.ownProcesses();
  const names = [ctx.serverName, ...ctx.hcNames.slice(0, run.scenario.headlessClients)];
  const logs = [run.logs.server, ...run.logs.hcs];
  const output = await Promise.all(names.map(async (name, index) => {
    const process = processes.find(p => p.commandLine.toLowerCase().includes(`-name=${name.toLowerCase()}`));
    if (!process) throw new Error(`CPU process not found for ${name}`);
    const boundaries = [];
    for (let boundary = 0; boundary < 4; boundary++) {
      const marker = await logs[index].waitFor(new RegExp(`\\[LCOWNER\\] WINDOW \\S+ \\S+ ${boundary} ([\\d.]+)`), 1200e3);
      if (!marker) throw new Error(`CPU boundary ${boundary} missing for ${name}`);
      boundaries.push({ boundary, tick: Number(marker[1]), ...await cpu(process.pid) });
    }
    return { name, pid: process.pid, boundaries };
  }));
  fs.writeFileSync(path.join(ctx.out, run.scenario.folder, 'cpu.json'), JSON.stringify(output, null, 2));
  return output;
}

module.exports = { measureCpu };
