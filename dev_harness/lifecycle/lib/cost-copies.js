const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', 'addons', 'telemetry', 'functions');
const INCLUDE = '#include "\\u\\uksf\\addons\\telemetry\\script_component.hpp"';

const FIELD_READS = [
  ['private _position = getPosASL _unit;', 'getPosASL _unit', '[0, 0, 0]', ['fields', 'position']],
  ['private _direction = vectorDir _unit;', 'vectorDir _unit', '[0, 1, 0]', ['direction']],
  ['private _velocity = velocity _unit;', 'velocity _unit', '[0, 0, 0]', ['velocity']],
  ['private _weapon = currentWeapon _unit;', 'currentWeapon _unit', '""', ['weapon']],
  ['if (_weapon isNotEqualTo "") then {_aim = _unit weaponDirection _weapon};', '_unit weaponDirection _weapon', '[0, 0, 1]', ['aim']],
  ['private _animation = animationState _unit;', 'animationState _unit', '"amovpercmstpsraswrfldnon"', ['animation']],
  ['private _stance = stance _unit;', 'stance _unit', '"STAND"', ['stance']],
  ['private _up = vectorUp _unit;', 'vectorUp _unit', '[0, 0, 1]', ['up']],
];
const VISIT = '    lc_costVisited set [netId _unit, true];';
const MOUNTED_DONE = '    _changed = [_entry, _now, _stamp] call FUNC(captureMounted);\n    PROFILE_STOP(mounted)';
const POSE_DONE = '    _changed = [_entry, _fields, _now, _stamp, _compare, 0] call PROFILED(captureSample);\n    PROFILE_STOP(sample)';

const FLUSH_BLOCK = [
  '        private _reply = "uksf" callExtension ["telemetry", [(_x select 0) select [1, 5], _x]];',
  '        if (_reply isEqualType []) then {_reply = _reply select 0};',
  '        if (_reply isNotEqualTo GVAR(droppedSeen)) then {',
  '            GVAR(droppedSeen) = _reply;',
  '            call FUNC(captureLimit);',
  '        };',
].join('\n');

const FLUSH_REPLACEMENT = [
  '        private _formatted = str _x;',
  '        ["extension", count _formatted] call lc_fnc_costBypass;',
].join('\n');

function readSource(name) {
  return fs.readFileSync(path.join(ROOT, name), 'utf8').replaceAll('\r\n', '\n');
}

function replaceOnce(source, from, to, label) {
  const count = source.split(from).length - 1;
  if (count !== 1) throw new Error(`${label} found ${count} times, expected 1`);
  return source.replace(from, to);
}

function absolutise(source) {
  return replaceOnce(source, '#include "script_component.hpp"', INCLUDE, 'script_component include');
}

function liveKey(part) {
  return `live${part[0].toUpperCase()}${part.slice(1)}`;
}

function countedFields(constant, source) {
  let text = absolutise(source);
  for (const [line, read, value, parts] of FIELD_READS) {
    const counted = parts.map(part => `["${constant ? part : liveKey(part)}"] call lc_fnc_costBypass;`).join(' ');
    text = replaceOnce(text, line, `${constant ? line.replace(read, value) : line} ${counted}`, line);
  }
  return `#define CAPTURE_PROFILE\n${text}`;
}

function constantFields(source = readSource('fnc_captureFields.sqf')) {
  return countedFields(true, source);
}

function liveFields(source = readSource('fnc_captureFields.sqf')) {
  return countedFields(false, source);
}

const FRAME_FLUSH = '    call FUNC(captureFlush);';
const CALL_LINE = FLUSH_BLOCK.split('\n')[0];
const CALL_COUNTED = `${CALL_LINE}\n        ["calls"] call lc_fnc_costBypass;`;

function skipFlush(source = readSource('fnc_captureFlush.sqf')) {
  return replaceOnce(absolutise(source), FLUSH_BLOCK, FLUSH_REPLACEMENT, 'telemetry batch callExtension');
}

function callFlush(source = readSource('fnc_captureFlush.sqf')) {
  return replaceOnce(absolutise(source), CALL_LINE, CALL_COUNTED, 'telemetry batch callExtension');
}

function profiledFrame(source = readSource('fnc_captureFrame.sqf')) {
  const routed = replaceOnce(absolutise(source), FRAME_FLUSH, '    call lc_fnc_costFlush;', 'profiled flush call');
  return `#define CAPTURE_PROFILE\n${replaceOnce(routed, 'private _sample = PROFILED(captureEntry);', 'private _sample = lc_costEntry;', 'profiled entry')}`;
}

function visitEntry(source = readSource('fnc_captureEntry.sqf')) {
  const mounted = replaceOnce(absolutise(source), MOUNTED_DONE, `${MOUNTED_DONE}\n${VISIT}`, 'mounted sample');
  return `#define CAPTURE_PROFILE\n${replaceOnce(mounted, POSE_DONE, `${POSE_DONE}\n${VISIT}`, 'pose sample')}`;
}

function costCopies() {
  return {
    'profiled_captureFieldsConstant.sqf': constantFields(),
    'profiled_captureFieldsLive.sqf': liveFields(),
    'profiled_captureFlushSkip.sqf': skipFlush(),
    'profiled_captureFlushCall.sqf': callFlush(),
    'profiled_captureFrameCost.sqf': profiledFrame(),
    'profiled_captureEntryCost.sqf': visitEntry(),
  };
}

module.exports = { constantFields, liveFields, skipFlush, callFlush, profiledFrame, costCopies, FLUSH_BLOCK };
