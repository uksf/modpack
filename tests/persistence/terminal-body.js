const fs = require('fs');
const { parseSqf } = require('../../dev_harness/lifecycle/lib/sqf');

const map = pairs => Object.fromEntries(pairs);

function readBody(raw) {
  const [type, eventPairs] = parseSqf(raw);
  if (type !== 'persistence_save') return null;
  const event = map(eventPairs);
  const data = map(event.data);
  data.objects = data.objects.map(map);
  data.players = Object.fromEntries(data.players.map(([uid, fields]) => [uid, map(fields)]));
  return { raw, event, data };
}

function terminalBody(requestFile) {
  if (!requestFile || !fs.existsSync(requestFile)) return null;
  const bodies = fs.readFileSync(requestFile, 'utf8').split('\n').filter(Boolean).map(line => readBody(JSON.parse(line))).filter(Boolean);
  return bodies.pop() || null;
}

const kind = value => Array.isArray(value) ? 'array' : typeof value;
const fieldKinds = record => Object.fromEntries(Object.keys(record).sort().map(key => [key, kind(record[key])]));

function terminalShape(body) {
  const player = Object.values(body.data.players)[0];
  return {
    session: Object.keys(body.event).sort(),
    data: Object.keys(body.data).sort(),
    object: body.data.objects[0] ? fieldKinds(body.data.objects[0]) : null,
    player: player ? Object.keys(player).sort() : null,
  };
}

module.exports = { terminalBody, terminalShape };
