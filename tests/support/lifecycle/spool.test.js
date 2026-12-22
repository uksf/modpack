const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { tempDir } = require('../temp-dir');
const { telemetryProducers } = require('./spool');

const RUN = '626eca32-8d2a-453e-a47e-7d98209f56a8';

function segment(producer, name) {
  return zlib.gzipSync([`H\t${RUN}\t${producer}\tplayer\t1\t0\t0`, 'S\t1\t0', `R\t26\t${producer}\t0\t${name}`, ''].join('\n'));
}

function runFolder() {
  const root = tempDir('lifecycle-spool-');
  const archive = path.join(root, 'telemetry-archive');
  fs.mkdirSync(archive);
  return { root, archive, log: `"arma3server_x64.exe" -profiles="${path.join(root, 'profiles', 'server')}" -name=server` };
}

test('a segment uploaded to the run archive and one still in the local spool are both read', () => {
  const { root, archive, log } = runFolder();
  const uploaded = segment('3', 'uid-a');
  fs.writeFileSync(path.join(archive, crypto.createHash('sha256').update(uploaded).digest('hex')), uploaded);
  const local = path.join(root, 'local');
  const producer = path.join(local, 'UKSF', 'telemetry', RUN, '4');
  fs.mkdirSync(producer, { recursive: true });
  fs.writeFileSync(path.join(producer, '000001.seg.gz'), segment('4', 'uid-b'));
  const rows = telemetryProducers(RUN, log, local).map(item => [item.producerId, item.segments, item.rawRows[0].fields[2]]);
  assert.deepEqual(rows.sort(), [['3', ['000001.seg.gz'], 'uid-a'], ['4', ['000001.seg.gz'], 'uid-b']]);
});

test('a server log without the profiles argument is refused by name', () => {
  assert.throws(() => telemetryProducers(RUN, 'no arguments here', ''), /server log has no -profiles argument/);
});
