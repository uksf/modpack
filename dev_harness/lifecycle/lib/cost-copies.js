const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', 'addons', 'telemetry', 'functions');
const INCLUDE = '#include "\\u\\uksf\\addons\\telemetry\\script_component.hpp"';

const FIELD_LINES = [
  ['private _position = getPosASL _unit;', 'private _position = [0, 0, 0]; ["fields"] call lc_fnc_costBypass;'],
  ['private _direction = vectorDir _unit;', 'private _direction = [0, 1, 0];'],
  ['private _velocity = velocity _unit;', 'private _velocity = [0, 0, 0];'],
  ['private _weapon = currentWeapon _unit;', 'private _weapon = "";'],
  ['if (_weapon isNotEqualTo "") then {_aim = _unit weaponDirection _weapon};', ''],
  ['private _animation = animationState _unit;', 'private _animation = "amovpercmstpsraswrfldnon";'],
  ['private _stance = stance _unit;', 'private _stance = "STAND";'],
  ['private _up = vectorUp _unit;', 'private _up = [0, 0, 1];'],
];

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

function constantFields(source = readSource('fnc_captureFields.sqf')) {
  let text = absolutise(source);
  for (const [from, to] of FIELD_LINES) text = replaceOnce(text, from, to, from);
  return `#define CAPTURE_PROFILE\n${text}`;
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
  return `#define CAPTURE_PROFILE\n${replaceOnce(absolutise(source), FRAME_FLUSH, '    call lc_fnc_costFlush;', 'profiled flush call')}`;
}

function costCopies() {
  return {
    'profiled_captureFieldsConstant.sqf': constantFields(),
    'profiled_captureFlushSkip.sqf': skipFlush(),
    'profiled_captureFlushCall.sqf': callFlush(),
    'profiled_captureFrameCost.sqf': profiledFrame(),
  };
}

module.exports = { constantFields, skipFlush, callFlush, profiledFrame, costCopies, FIELD_LINES, FLUSH_BLOCK };
