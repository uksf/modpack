const test = require('node:test');
const assert = require('node:assert/strict');
const { settingsEnv } = require('./api');

test('development settings become API process environment keys', () => {
  assert.deepEqual(settingsEnv({ appSettings: { connectionStrings: { database: 'mongodb://localhost/test' }, enabled: true }, Kestrel: { Ports: [5510, 5511] } }), {
    appSettings__connectionStrings__database: 'mongodb://localhost/test',
    appSettings__enabled: 'true',
    Kestrel__Ports__0: '5510',
    Kestrel__Ports__1: '5511',
  });
});
