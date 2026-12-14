const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { Log } = require('./lib/logs');
const { read, analyze } = require('./lib/player-report');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = {
  description: 'Player input and near/far owner-local frame truth at 20 Hz',
  scenario: { world: 'Altis', headlessClients: 1, player: true, ownerCapture: { rateHz: 20, seconds: 30, infantry: 8, groups: 2, vehicles: 0, settle: 30, pairs: 6, truth: true, playerTest: true } },
  async run(run, ctx) {
    const dir = path.join(ctx.out, run.scenario.name);
    const client = new Log('client', () => run.player.rpt);
    const logs = [run.logs.server, ...run.logs.hcs, client];
    if (!await client.waitFor(/\[LCOWNER\] WINDOW client \S+ 0 /, 300e3)) throw new Error('client capture window did not start');
    const stopFile = path.join(dir, 'input.stop');
    fs.rmSync(stopFile, { force: true });
    const driver = spawn('C:/Program Files/AutoHotkey/AutoHotkey.exe', [path.join(__dirname, 'input', 'player.ahk'), String(run.player.pid), String(process.pid), stopFile], { stdio: 'ignore' });
    run.note('input driver started', String(driver.pid));
    let shot = 0;
    const screenshot = setInterval(() => { shot++; run.player.screenshot(path.join(dir, `moving-${shot}.jpg`)); }, 60000);
    try {
      for (const log of logs) {
        if (!await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ times/, 900e3)) throw new Error(`${log.name} did not finish capture`);
      }
    } finally {
      clearInterval(screenshot);
      fs.writeFileSync(stopFile, 'stop');
      for (let i = 0; i < 50 && driver.exitCode === null; i++) await sleep(100);
      if (driver.exitCode === null) throw new Error('input driver did not stop');
      run.note('input driver stopped', String(driver.exitCode));
    }
    const machines = [];
    for (const log of logs) machines.push({ role: log === client ? 'client' : log === run.logs.server ? 'server' : 'hc', ...await read(log.file) });
    const report = analyze(machines, run.scenario.ownerCapture.rateHz);
    fs.writeFileSync(path.join(dir, 'player-report.json'), JSON.stringify(report, null, 2));
    run.check('complete truth, capture and FPS logs', report.complete);
    run.check('scripted input proven before scoring', report.inputProof.pass, JSON.stringify(report.inputProof));
    run.check('player scores available', report.scores.length === (run.scenario.ownerCapture.rateHz === 20 ? 16 : 12));
    run.check('every on window holds captured player samples', !!report.samplesPerWindow && report.samplesPerWindow.length === run.scenario.ownerCapture.pairs && report.samplesPerWindow.every(count => count >= 2), JSON.stringify(report.samplesPerWindow));
    await run.stop();
    await run.waitForExit(240e3);
  },
};
