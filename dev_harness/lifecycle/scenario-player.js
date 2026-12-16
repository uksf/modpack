const fs = require('fs'), path = require('path');
const { analyze, unscored } = require('./lib/player-report');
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
    let reports;
    try {
      reports = await captureAfterShutdown(run, ctx, logs);
    } finally {
      clearInterval(screenshot);
    }
    const report = analyze(reports.map(({ machine, samples }) => ({ ...machine, rows: samples.filter(sample => sample.kind === 0) })));
    fs.writeFileSync(path.join(dir, 'player-report.json'), JSON.stringify(report, null, 2));
    run.check('complete truth and FPS logs', report.complete);
    run.check('scripted input proven before scoring', report.inputProof.pass, JSON.stringify(report.inputProof));
    const empty = unscored(report.scores);
    run.check('every player score source and method scored truth frames', report.scores.length === 12 && empty.length === 0, empty.length ? `unscored: ${empty.join(', ')}` : `${report.scores.length} score rows`);
    run.check('every on window holds captured player samples', !!report.samplesPerWindow && report.samplesPerWindow.length === run.scenario.ownerCapture.pairs && report.samplesPerWindow.every(count => count >= 2), JSON.stringify(report.samplesPerWindow));
  },
};
