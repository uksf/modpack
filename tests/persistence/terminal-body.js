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

module.exports = { terminalShape };
