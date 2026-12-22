const test = require('node:test');
const assert = require('node:assert/strict');
const { terminalShape } = require('./terminal-body');

test('the shape of a save lists its session, data, object and player fields', () => {
  const body = {
    event: { sessionId: 's', key: 'k', partial: false, data: [] },
    data: { players: { u1: { position: [3, 4, 0], loadout: [] } }, objects: [{ position: [1.5, 2, 0], id: 'a', customName: '' }], lc_terminal: 'kept' },
  };
  assert.deepEqual(terminalShape(body), {
    session: ['data', 'key', 'partial', 'sessionId'],
    data: ['lc_terminal', 'objects', 'players'],
    object: { customName: 'string', id: 'string', position: 'array' },
    player: ['loadout', 'position'],
  });
});
