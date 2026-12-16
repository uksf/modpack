const fs = require('fs'), path = require('path');
const { packPbo } = require('../lifecycle/lib/pack-pbo');
const here = __dirname;
const harness = path.join(here, '../lifecycle/mission/mission.sqm');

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
