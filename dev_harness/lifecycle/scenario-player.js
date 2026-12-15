const fs = require('fs'), path = require('path');
const { analyze } = require('./lib/player-report');
const { ownerLogs, captureAfterShutdown } = require('./lib/owner-run');

module.exports = {
  description: 'Scripted player movement on the player machine and near/far owner-local frame truth compared with the captured segments',
  scenario: { world: 'Altis', headlessClients: 1, player: true, ownerCapture: { seconds: 30, infantry: 8, groups: 2, vehicles: 0, settle: 30, pairs: 6, truth: true, playerTest: true } },
  async run(run, ctx) {
    const dir = path.join(ctx.out, run.scenario.name);
    const logs = ownerLogs(run);
    const client = logs.at(-1);
    if (!await client.waitFor(/\[LCOWNER\] WINDOW client \S+ 0 /, 300e3)) throw new Error('client capture window did not start');
    let shot = 0;
    const screenshot = setInterval(() => { shot++; run.player.screenshot(path.join(dir, `moving-${shot}.jpg`)); }, 60000);
    try {
      for (const log of logs) {
        if (!await log.waitFor(/\[LCOWNER\] END \S+ \S+ \d+ truth/, 900e3)) throw new Error(`${log.name} did not finish capture`);
      }
    } finally {
      clearInterval(screenshot);
    }
    const reports = await captureAfterShutdown(run, ctx, logs);
    const report = analyze(reports.map(({ machine, samples }) => ({ ...machine, rows: samples.filter(sample => sample.kind === 0) })));
    fs.writeFileSync(path.join(dir, 'player-report.json'), JSON.stringify(report, null, 2));
    run.check('complete truth and FPS logs', report.complete);
    run.check('scripted input proven before scoring', report.inputProof.pass, JSON.stringify(report.inputProof));
    run.check('player scores available', report.scores.length === 12, String(report.scores.length));
    run.check('every on window holds captured player samples', !!report.samplesPerWindow && report.samplesPerWindow.length === run.scenario.ownerCapture.pairs && report.samplesPerWindow.every(count => count >= 2), JSON.stringify(report.samplesPerWindow));
  },
};
