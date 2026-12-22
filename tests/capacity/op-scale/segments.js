const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function parseSegment(gzip) {
  const text = zlib.gunzipSync(gzip).toString('utf8');
  const header = text.slice(0, text.indexOf('\n')).split('\t');
  const kinds = {};
  for (const [, kind] of text.matchAll(/^R\t(\d+)/gm)) kinds[kind] = (kinds[kind] || 0) + 1;
  return { runId: header[1], producerId: Number(header[2]), segNo: Number(header[4]), openedMs: Number(header[5]), bytes: gzip.length, kinds };
}

function archiveReader(dir) {
  const seen = new Map();
  return () => {
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (/^[0-9a-f]{64}$/.test(name) && !seen.has(name)) seen.set(name, parseSegment(fs.readFileSync(path.join(dir, name))));
    }
    return [...seen.values()];
  };
}

function spoolFiles(root) {
  const found = [];
  const walk = dir => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/^\d{6}\.(open|seg\.gz)$/.test(entry.name)) {
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        if (stat) found.push({ producerId: Number(path.basename(dir)), name: entry.name, sealed: entry.name.endsWith('.gz'), bytes: stat.size });
      }
    }
  };
  walk(root);
  return found;
}

module.exports = { parseSegment, archiveReader, spoolFiles };
