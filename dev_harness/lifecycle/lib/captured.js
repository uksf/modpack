const path = require('path');
const { readCaptured } = require('./spool_lines');
const { binDir } = require('./api');

function readRunSegments(run, ctx, runId) {
  const text = run.logs.server.text();
  const exe = (text.match(/"([^"]+arma3server_x64.exe)"/) || [])[1];
  const roots = [
    path.join(ctx.vars.SERVER_PATH_DEV, 'uksf_telemetry'),
    exe ? path.join(path.dirname(exe), 'uksf_telemetry') : '',
    path.join(process.env.ARMA || 'B:/Steam/steamapps/common/Arma 3', 'uksf_telemetry'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'UKSF', 'telemetry') : '',
  ];
  const store = ctx.api ? ctx.api.extraEnv.Telemetry__StorageRoot || path.join(binDir(ctx.api.apiDir), 'telemetry') : '';
  const archived = runId && ctx.db ? ctx.db('telemetry-segments', { runId }) : [];
  ctx.log(`capture archive ${archived.length} segment(s) from ${store}`);
  return readCaptured(roots, store, archived, runId);
}

module.exports = { readRunSegments };
