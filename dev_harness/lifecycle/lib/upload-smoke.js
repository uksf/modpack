const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function storedSegment(archive, bytes) {
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  const file = path.join(archive, hash);
  if (!fs.existsSync(file)) return null;
  const stored = fs.readFileSync(file);
  return stored.equals(bytes) ? { hash, bytes: stored.length } : null;
}

module.exports = { storedSegment };
