const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { terminalBody, terminalShape } = require('./terminal-body');
const { tempDir } = require('../../dev_harness/lifecycle/lib/tempdirs');

test('the last persistence_save request is read into session, objects, players and serializer fields', () => {
  const file = path.join(tempDir('terminal-body-'), 'request.log');
  const early = '["persistence_save",[["key","k"],["sessionId","s"],["data",[["objects",[]],["players",[]],["lc_terminal","early"]]],["partial",false]]]';
  const last = '["persistence_save",[["key","k"],["sessionId","s"],["data",[["objects",[[["id","a"],["position",[1.5,2,0]],["customName",""]]]],["players",[["u1",[["position",[3,4,0]],["loadout",[]]]]]],["lc_terminal","quote "" kept"]]],["partial",false]]]';
  fs.writeFileSync(file, [early, '["mission_ended",[]]', last].map(line => JSON.stringify(line)).join('\n') + '\n');
  const body = terminalBody(file);
  assert.equal(body.data.lc_terminal, 'quote " kept');
  assert.deepEqual(body.data.players.u1.position, [3, 4, 0]);
  assert.deepEqual(terminalShape(body), {
    session: ['data', 'key', 'partial', 'sessionId'],
    data: ['lc_terminal', 'objects', 'players'],
    object: { customName: 'string', id: 'string', position: 'array' },
    player: ['loadout', 'position'],
  });
});
