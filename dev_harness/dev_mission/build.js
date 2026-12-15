const fs = require('fs'), path = require('path'), crypto = require('crypto');
const here = __dirname;
const harness = path.join(here, '../lifecycle/mission/mission.sqm');

function packPbo(files) {
  const z = s => Buffer.from(s + '\0', 'latin1');
  const u32 = (...v) => { const x = Buffer.alloc(4 * v.length); v.forEach((n, i) => x.writeUInt32LE(n >>> 0, i * 4)); return x; };
  const head = [z(''), u32(0x56657273, 0, 0, 0, 0), z('')];
  const now = Math.floor(Date.now() / 1000);
  for (const [name, data] of files) head.push(z(name), u32(0, data.length, 0, now, data.length));
  head.push(z(''), u32(0, 0, 0, 0, 0));
  const body = Buffer.concat([...head, ...files.map(f => f[1])]);
  return Buffer.concat([body, Buffer.from([0]), crypto.createHash('sha1').update(body).digest()]);
}

const description = fs.readFileSync(path.join(here, 'tpl/description.ext'), 'latin1')
  .replace(/persistenceKey\s*=\s*"[^"]*";/, 'persistenceKey = "opdatatest";')
  .replace(/onLoadName\s*=\s*"[^"]*";/, 'onLoadName = "UKSF: Op Data Test";')
  .replace(/onLoadMission\s*=\s*"[^"]*";/, 'onLoadMission = "UKSF: Op Data Test";')
  .replace(/overviewText\s*=\s*"[^"]*";/, 'overviewText = "Operation data test mission. Not a campaign mission.";')
  .replace(/minPlayers\s*=\s*\d+;/, 'minPlayers = 1;')
  .replace(/respawnTemplates\[\]\s*=\s*\{[^}]*\};/, 'respawnTemplates[] = {};') + '\r\nskipLobby = 1;\r\njoinUnassigned = 0;\r\nbriefing = 0;\r\ndebriefing = 0;\r\n';
for (const key of ['persistenceKey = "opdatatest";', 'minPlayers = 1;', 'respawnTemplates[] = {};']) {
  if (!description.includes(key)) throw new Error(`description.ext missing ${key}`);
}
const sqm = fs.readFileSync(harness, 'latin1').replace('author="UKSF lifecycle harness"', 'author="UKSF op data test"');

const files = [
  ['description.ext', Buffer.from(description, 'latin1')],
  ['mission.sqm', Buffer.from(sqm, 'latin1')],
  ['cba_settings.sqf', fs.readFileSync(path.join(here, 'tpl/cba_settings.sqf'))],
  ['uksf.paa', fs.readFileSync(path.join(here, 'tpl/uksf.paa'))],
  ...['init.sqf', 'odtServer.sqf', 'odtPlayer.sqf'].map(f => [f, fs.readFileSync(path.join(here, 'src', f))]),
];
const out = path.resolve(process.argv[2] || path.join(here, '0OpDataTest.VR.pbo'));
fs.writeFileSync(out, packPbo(files));
console.log(out, fs.statSync(out).size);
