const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const drainPath = path.join(__dirname, '../../../addons/lifecycle/functions/fnc_drain.sqf');
const phasePath = path.join(__dirname, '../../../addons/lifecycle/functions/fnc_phase.sqf');

function resultBlock() {
  const drain = fs.readFileSync(drainPath, 'utf8');
  const start = drain.indexOf('if (_mode isEqualTo "result")');
  const end = drain.indexOf('if (isNil QGVAR(drain))');
  assert.ok(start > 0 && end > start, 'drain result mode not found');
  return drain.slice(start, end);
}

function lateBranch(result) {
  const start = result.indexOf('if (_late) exitWith');
  assert.ok(start > 0, 'late confirmed seal is dropped instead of reported');
  const end = result.indexOf('};', start);
  assert.ok(end > start, 'late seal branch does not close');
  return result.slice(start, end);
}

test('endMission and plain restart report a confirmed late seal on its run without extending the drain', () => {
  const phase = fs.readFileSync(phasePath, 'utf8');
  assert.match(phase, /\["drain", \[0, 45\] select \(GVAR\(goal\) isEqualTo "shutdown"\)\]/, 'end and restart drains are not the zero-wait path');
  const result = resultBlock();
  const late = lateBranch(result);
  assert.match(result, /_run isNotEqualTo "" && \{_run isNotEqualTo GVAR\(runId\)\}/, 'a late seal can be reported on a different run');
  assert.match(late, /\["producer", \[\["id", _producerId\], \["seal", _result\]\]\] call FUNC\(report\)/, 'confirmed late seal is not reported');
  assert.match(late, /_result in \["done", "sealed", "failed"\]/, 'late report is not limited to a confirmed seal');
  assert.doesNotMatch(late, /FUNC\(phase\)|phaseDeadlineAt|GVAR\(waiting\)|GVAR\(drain\)|FUNC\(command\)/, `late seal changes the drain: ${late}`);
});

test('a departed producer is not given a confirmed seal by a late result', () => {
  const result = resultBlock();
  const late = lateBranch(result);
  assert.match(result, /_producerId in GVAR\(results\)/, 'a producer that already departed can still take a seal');
  assert.doesNotMatch(late, /"departed"/, 'late branch treats departure as a confirmed seal');
});
