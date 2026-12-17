const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');
const { tempDir } = require('./tempdirs');

process.env.LOCALAPPDATA = tempDir('client-logs-');
const reports = path.join(process.env.LOCALAPPDATA, 'Arma 3');
fs.mkdirSync(reports);
let args;
const spawn = childProcess.spawn;
childProcess.spawn = (exe, argv) => {
  args = argv;
  fs.writeFileSync(path.join(reports, 'arma3_x64_b.rpt'), argv.join(' '));
  return { pid: 123, unref() {} };
};
const { Player } = require('./arma');
childProcess.spawn = spawn;

test('a relaunched player selects the RPT carrying its unique launch argument', async () => {
  fs.writeFileSync(path.join(reports, 'arma3_x64_a.rpt'), '-lcRun=run -lcLaunch=previous');
  const player = new Player({ port: 2302, password: 'p', mods: [], log() {}, runToken: 'run', apiUrl: 'http://127.0.0.1:5599' });
  player.ownedClients = () => [];
  await player.launch();
  assert.match(args.join(' '), /-lcLaunch=[a-f0-9-]+/);
  assert.ok(args.includes('-apiUrl=http://127.0.0.1:5599'));
  assert.equal(player.rpt, path.join(reports, 'arma3_x64_b.rpt'));
});
