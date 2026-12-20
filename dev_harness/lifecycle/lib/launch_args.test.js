const test = require('node:test');
const assert = require('node:assert/strict');
const { dediArgs } = require('./launch_args');

test('dediArgs emits the telemetry slot identity the extension parses', () => {
  assert.deepEqual(
    dediArgs({ name: 'LifecycleTest', port: 2412, profiles: 'P', apiUrl: 'http://127.0.0.1:5510', server: 'srv', launch: 'abc' }),
    [
      '-port=2412',
      '-profiles=P',
      '-name=LifecycleTest',
      '-apiUrl=http://127.0.0.1:5510',
      '-world=empty',
      '-uksfTelemetryServer=srv',
      '-uksfTelemetrySlot=dedi',
      '-uksfTelemetryLaunch=abc',
    ],
  );
});
