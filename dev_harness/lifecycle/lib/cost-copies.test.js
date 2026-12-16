const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { constantFields, skipFlush, costCopies } = require('./cost-copies');

function routesToMissionFlush(text) {
  return text.includes('call lc_fnc_costFlush;') && !text.includes('call FUNC(captureFlush);') && !text.includes('uksf_telemetry_fnc_captureFlush');
}

test('flush route checker accepts a mission call and rejects the production call', () => {
  assert.equal(routesToMissionFlush('    call lc_fnc_costFlush;\n'), true);
  assert.equal(routesToMissionFlush('    call FUNC(captureFlush);\n'), false);
  assert.equal(routesToMissionFlush('    call uksf_telemetry_fnc_captureFlush;\n'), false);
});

test('generated profiled caller routes flush to the mission function', () => {
  const caller = costCopies()['profiled_captureFrameCost.sqf'] || '';
  assert.equal(routesToMissionFlush(caller), true, caller ? 'profiled caller still calls the production flush' : 'profiled caller missing; frame still includes the production flush');
  const cost = fs.readFileSync(path.join(__dirname, '../mission/costcompare.sqf'), 'utf8');
  const owner = fs.readFileSync(path.join(__dirname, '../mission/ownerprofile.sqf'), 'utf8');
  assert.match(cost, /uksf_telemetry_profiled_captureFrame = compile preprocessFileLineNumbers "profiled_captureFrameCost\.sqf"/, 'cost path does not install the generated caller');
  assert.match(cost, /GVAR\(captureChunks\) \+ \[GVAR\(captureChunk\)\]/, 'mission flush does not count captureChunks plus captureChunk');
  assert.match(cost, /\(_x select 0\) isNotEqualTo "#"/, 'mission flush does not exclude stamp rows');
  assert.equal(cost.includes('captureFrames'), false, 'mission flush still reads obsolete captureFrames');
  assert.equal(owner.includes('uksf_telemetry_fnc_captureFlush ='), false, 'ownerprofile still replaces the production flush');
  assert.equal(owner.includes('captureFrames'), false, 'ownerprofile still reads obsolete captureFrames');
});

test('normal flush copy counts the extension call and skip copy does not call it', () => {
  const copies = costCopies();
  const normal = copies['profiled_captureFlushCall.sqf'] || '';
  const skip = copies['profiled_captureFlushSkip.sqf'];
  assert.equal(skip.includes('callExtension'), false);
  assert.equal(normal.includes('"uksf" callExtension ["telemetry"'), true, 'normal flush copy does not call the telemetry batch extension');
  assert.equal(normal.includes('["calls"] call lc_fnc_costBypass'), true, 'normal flush copy does not count the extension call');
});

const LIVE_POSE = ['getPosASL ', 'vectorDir ', 'velocity _unit', 'currentWeapon ', 'weaponDirection ', 'animationState ', 'stance _unit', 'vectorUp '];

test('constant copy counts each replaced pose read', () => {
  const text = constantFields();
  for (const part of ['position', 'direction', 'velocity', 'weapon', 'aim', 'animation', 'stance', 'up']) {
    assert.equal(text.includes(`["${part}"] call lc_fnc_costBypass`), true, `${part} bypass not counted`);
  }
});

test('comparison entry copy records a local fixture visit', () => {
  const copies = costCopies();
  const entry = copies['profiled_captureEntryCost.sqf'] || '';
  assert.match(entry, /lc_costVisited set \[netId _unit, true\]/, entry ? 'entry copy does not record the visit' : 'comparison entry copy missing');
  const frame = copies['profiled_captureFrameCost.sqf'] || '';
  assert.match(frame, /private _sample = lc_costEntry;/, 'frame copy does not use the visit entry');
});

test('cost log separates the stop drain from periodic calls', () => {
  const cost = fs.readFileSync(path.join(__dirname, '../mission/costcompare.sqf'), 'utf8');
  assert.match(cost, /GVAR\(captureChunk\)/, 'cost log does not read the pending chunk');
  assert.match(cost, /drain/, 'cost log does not record the stop drain');
  assert.equal(cost.includes('diag_log'), false, 'cost log added a diag_log');
});

test('constant pose copy drops engine field reads and keeps the row build', () => {
  const text = constantFields();
  const live = LIVE_POSE.filter(token => text.includes(token));
  assert.deepEqual(live, []);
  assert.equal(text.includes('["fields"] call lc_fnc_costBypass'), true);
  assert.equal((text.match(/lc_fnc_costBypass/g) || []).length, 9);
  assert.equal(text.includes('[_id] + _position + _direction + _velocity + [_animation, _stance] + _aim + [_late]'), true);
  assert.equal(text.includes('[_id] + _position + _direction + _up + _velocity + [_late]'), true);
  assert.equal(text.startsWith('#define CAPTURE_PROFILE\n#include "\\u\\uksf\\addons\\telemetry\\script_component.hpp"'), true);
});

test('skip flush copy formats chunks and does not call the extension', () => {
  const text = skipFlush();
  assert.equal(text.includes('callExtension'), false);
  assert.equal(text.includes('toFixed 4'), true);
  assert.equal(text.includes('toFixed -1'), true);
  assert.equal(text.includes('private _formatted = str _x;'), true);
  assert.equal(text.includes('["extension", count _formatted] call lc_fnc_costBypass'), true);
  assert.equal(text.includes('GVAR(captureChunks) = [];'), true);
  assert.equal(text.includes('GVAR(captureChunk) = [];'), true);
});

const VISIT = 'lc_costVisited set [netId _unit, true];';
const MOUNTED_SAMPLE = '    _changed = [_entry, _now, _stamp] call FUNC(captureMounted);\n';
const POSE_SAMPLE = '    _changed = [_entry, _fields, _now, _stamp, _compare, 0] call PROFILED(captureSample);\n';

function entryPath(mounted) {
  const entry = costCopies()['profiled_captureEntryCost.sqf'];
  const branch = entry.indexOf('if (_mounted) then {');
  const otherwise = entry.indexOf('} else {', branch);
  const common = entry.slice(0, branch);
  const body = mounted ? entry.slice(branch, otherwise) : entry.slice(otherwise, entry.indexOf('\nif (_changed) then {', otherwise));
  const call = mounted ? MOUNTED_SAMPLE : POSE_SAMPLE;
  const at = body.indexOf(call);
  assert.ok(branch > 0 && otherwise > branch && at >= 0, `entry copy lost its ${mounted ? 'mounted' : 'pose'} sample call`);
  return { beforeSample: common + body.slice(0, at), afterSample: body.slice(at + call.length) };
}

test('entry copy does not count an unmounted fixture that stops before its pose sample', () => {
  assert.equal(entryPath(false).beforeSample.includes('lc_costVisited'), false, 'visit recorded before the pose sample completed');
});

test('entry copy does not count a mounted driver that stops before its sample', () => {
  assert.equal(entryPath(true).beforeSample.includes('lc_costVisited'), false, 'visit recorded before the mounted sample completed');
});

test('entry copy counts a completed unchanged pose sample', () => {
  assert.deepEqual(entryPath(false).afterSample.split('\n').slice(0, 2).map(text => text.trim()), ['PROFILE_STOP(sample)', VISIT]);
});

test('entry copy counts a completed unchanged mounted sample', () => {
  assert.deepEqual(entryPath(true).afterSample.split('\n').slice(0, 2).map(text => text.trim()), ['PROFILE_STOP(mounted)', VISIT]);
});
