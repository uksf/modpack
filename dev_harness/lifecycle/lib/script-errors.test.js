const test = require('node:test');
const assert = require('node:assert/strict');
const { telemetryScriptErrors } = require('./script-errors');

test('a telemetry function error names the file, line and error type', () => {
  const text = [
    ' 4:10:25 Error in expression <_poseChanged = ((_fields select [1, 3]) vectorDistance (_written select [1, 3]))>',
    ' 4:10:25   Error position: <vectorDistance (_written select [1, 3]))>',
    ' 4:10:25   Error Type String, expected Number',
    ' 4:10:25 File /u/uksf/addons/telemetry/functions/fnc_captureEntry.sqf..., line 75',
    ' 4:10:26 Error: Bone cheek_lf doesn\'t exist in skeleton OFP2_ManSkeleton',
    ' 4:10:27 File /u/uksf/addons/lifecycle/functions/fnc_other.sqf..., line 3',
  ].join('\r\n');
  assert.deepEqual(telemetryScriptErrors(text), ['fnc_captureEntry.sqf:75 Error Type String, expected Number']);
  assert.deepEqual(telemetryScriptErrors(' 4:10:26 Error: Bone cheek_lf doesn\'t exist'), []);
});
