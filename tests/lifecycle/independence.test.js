const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'addons', 'lifecycle');
const named = /\b(?:persistence|telemetry|api)\b/i;

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
}

test('lifecycle names no persistence, telemetry or api', () => {
  const hits = files(root).flatMap(file => {
    const text = fs.readFileSync(file, 'utf8');
    return text.split(/\r?\n/).flatMap((line, index) => (
      named.test(line) ? [`${path.relative(root, file)}:${index + 1}: ${line.trim()}`] : []
    ));
  });
  assert.deepEqual(hits, []);
});
