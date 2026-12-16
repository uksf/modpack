const test = require('node:test');
const assert = require('node:assert/strict');
const { constantFields, skipFlush } = require('./cost-copies');

const LIVE_POSE = ['getPosASL ', 'vectorDir ', 'velocity _unit', 'currentWeapon ', 'weaponDirection ', 'animationState ', 'stance _unit', 'vectorUp '];

test('constant pose copy drops engine field reads and keeps the row build', () => {
  const text = constantFields();
  const live = LIVE_POSE.filter(token => text.includes(token));
  assert.deepEqual(live, []);
  assert.equal(text.includes('["fields"] call lc_fnc_costBypass'), true);
  assert.equal((text.match(/lc_fnc_costBypass/g) || []).length, 1);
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
