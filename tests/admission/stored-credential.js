const fs = require('fs');
const path = require('path');

function storedCredential(spool) {
  const file = path.join(spool, 'upload.credential');
  if (!fs.existsSync(file)) return { ok: false, detail: `missing ${file}` };
  const text = fs.readFileSync(file, 'utf8');
  const split = text.indexOf('\n');
  const issuer = split < 0 ? '' : text.slice(0, split);
  const token = split < 0 ? '' : text.slice(split + 1);
  if (!/^https?:\/\/\S+$/.test(issuer)) return { ok: false, detail: `${file} has no issuer URL` };
  if (!token || /\s/.test(token)) return { ok: false, detail: `${file} has no single-word token` };
  return { ok: true, detail: `${file} issuer ${issuer} token ${token.length} chars` };
}

module.exports = { storedCredential };
