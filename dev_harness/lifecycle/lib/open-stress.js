const fs = require('fs');
const path = require('path');
const { gzipSync } = require('zlib');
const { armaProcesses } = require('./arma');

function seedOpenStress(ctx, serverId, count) {
  const server = armaProcesses().find(process => process.commandLine.split(/\s+/).includes(`-uksfTelemetryServer=${serverId}`) && process.commandLine.split(/\s+/).includes('-uksfTelemetrySlot=dedi'));
  if (!server) throw new Error(`cannot seed open stress: dedicated process for ${serverId} was not found`);
  const launch = (server.commandLine.match(/(?:^|\s)-uksfTelemetryLaunch=([A-Za-z0-9_-]+)/) || [])[1];
  if (!launch) throw new Error(`cannot seed open stress: launch id missing on pid ${server.pid}`);
  const root = path.join(ctx.vars.SERVER_PATH_DEV, 'uksf_telemetry', serverId);
  for (const slot of ['dedi', 'hc-0', 'hc-1']) {
    for (let index = 1; index <= count; index++) {
      const run = `leftover-${index}`;
      const folder = path.join(root, slot, launch, run, '1');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, '000001.open'), `H\t1\t${run}\t1\t1\nS\t0\nR\t0\t0\n`);
      fs.writeFileSync(path.join(folder, '000002.seg.gz'), gzipSync(`H\t1\t${run}\t1\t2\nS\t0\nR\t0\t0\n`));
    }
  }
  ctx.openStress = { root, launch, count };
  ctx.log(`open stress seeded ${count} leftovers per slot in ${root} launch ${launch}`);
}

module.exports = { seedOpenStress };
