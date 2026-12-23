const { parseSqf } = require('../sqf');

function events(text, name) {
  const out = [];
  let pending = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = line.match(/\[LC\] (\S+) server [\d.]+ (.*)$/);
    if (!match || match[1] !== name) continue;
    const data = match[2].trim();
    const part = data.match(/^#part (\d+) (\d+) \|(.*)\|$/);
    if (!part) { out.push(data); continue; }
    if (+part[1] === 0) pending = '';
    if (pending === null) continue;
    pending += part[3];
    if (+part[1] === +part[2] - 1) { out.push(pending); pending = null; }
  }
  return out;
}

function keyed(lines) {
  return Object.fromEntries(lines.map(line => {
    const space = line.indexOf(' ');
    return [line.slice(0, space), parseSqf(line.slice(space + 1))];
  }));
}

module.exports = { events, keyed };
